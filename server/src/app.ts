import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import express, { type ErrorRequestHandler } from "express";
import type { Logger } from "pino";
import { LlmError, type Interpreter } from "./llm.js";
import { generateHandover } from "./pipeline.js";
import { handoverRequest } from "./request.js";
import { HANDOVER_RATE_LIMIT, rateLimit, type RateLimit } from "./rate-limit.js";
import { handoverResponse } from "./response.js";

interface Options {
  logger: Logger;
  webDir: string;
  // Read by GET /sample only.
  dataDir: string;
  interpret: Interpreter;
  handoverLimit?: RateLimit;
}

export function createApp({ logger, webDir, dataDir, interpret, handoverLimit = HANDOVER_RATE_LIMIT }: Options) {
  const app = express();

  app.use((_req, res, next) => {
    res.locals.requestId = randomUUID();
    res.locals.logger = logger.child({ requestId: res.locals.requestId });
    res.setHeader("X-Request-Id", res.locals.requestId);
    next();
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/sample", async (_req, res) => {
    const [events, proseText] = await Promise.all(
      ["events.json", "night-logs.md"].map((file) => readFile(join(dataDir, file), "utf8")),
    );
    const { hotel, events: list } = JSON.parse(events);
    res.json({ hotel, events: list, proseText });
  });

  app.post("/handover", rateLimit(handoverLimit), express.json({ limit: "1mb" }), async (req, res) => {
    let log: Logger = res.locals.logger;
    if (!req.is("application/json")) {
      log.warn({ stage: "validate", reason: "not_json_content_type" }, "handover rejected");
      res.status(415).json({ error: { message: "Send the body with Content-Type: application/json." } });
      return;
    }

    const parsed = handoverRequest.safeParse(req.body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));
      log.warn(
        {
          stage: "validate",
          hotelId: req.body?.hotel?.id,
          morningDate: req.body?.morningDate,
          reason: "invalid_request",
          issues,
        },
        "handover rejected",
      );
      res.status(400).json({ error: { message: "Invalid request.", issues } });
      return;
    }

    const { hotel, events, proseText, morningDate } = parsed.data;
    log = log.child({ hotelId: hotel.id, morningDate });
    res.locals.logger = log;

    if (events.length === 0 && proseText.trim() === "") {
      log.warn({ stage: "validate", reason: "empty_feed" }, "handover has no input");
      res.json(
        handoverResponse.parse({
          morningDate,
          items: [],
          sources: {},
          warnings: ["No input received; verify the feed."],
          omitted: [],
        }),
      );
      return;
    }

    res.json(await generateHandover(parsed.data, interpret, log));
  });

  app.use(express.static(webDir));

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    const log: Logger = res.locals.logger;
    const respond = (status: number, message: string) => res.status(status).json({ error: { message } });

    if (error instanceof LlmError) {
      log.error({ status: error.status, reason: error.message }, "handover not generated");
      respond(error.status, "The handover could not be generated. This does not mean the night was clear.");
    } else if (error.status >= 400 && error.status < 500) {
      // body-parser marks client mistakes with a 4xx status. Its errors carry the raw body, so only the type is logged.
      log.warn({ stage: "validate", reason: error.type, status: error.status }, "request failed");
      respond(error.status, error.type === "entity.parse.failed" ? "Request body is not valid JSON." : error.message);
    } else {
      // The stack locates the bug. The message is left out because it could quote guest data.
      const stack = error instanceof Error ? error.stack?.split("\n").filter((line) => /^\s+at /.test(line)) : undefined;
      log.error({ status: 500, reason: error?.name, stack }, "request failed");
      respond(500, "Internal error. This does not mean the night was clear.");
    }
  };
  app.use(handleError);

  return app;
}
