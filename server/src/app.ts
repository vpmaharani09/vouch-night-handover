import express, { type ErrorRequestHandler } from "express";
import type { Logger } from "pino";
import { handoverRequest } from "./request.js";
import { handoverResponse } from "./response.js";
import { splitShift } from "./shift.js";

export function createApp({ logger, webDir }: { logger: Logger; webDir: string }) {
  const app = express();

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.post("/handover", express.json({ limit: "1mb" }), (req, res) => {
    if (!req.is("application/json")) {
      logger.warn({ reason: "not_json_content_type" }, "handover rejected");
      res.status(415).json({ error: { message: "Send the body with Content-Type: application/json." } });
      return;
    }

    const parsed = handoverRequest.safeParse(req.body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));
      logger.warn(
        {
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
    const context = { hotelId: hotel.id, morningDate };

    if (events.length === 0 && proseText.trim() === "") {
      logger.warn({ ...context, reason: "empty_feed" }, "handover has no input");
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

    const shift = splitShift(events, morningDate, hotel.timezone);
    logger.warn(
      {
        ...context,
        reason: "pipeline_not_built",
        earlierEvents: shift.earlier.length,
        tonightEvents: shift.tonight.length,
        excludedByCutoff: shift.excluded.length,
      },
      "handover not generated",
    );
    res.status(501).json({
      error: { message: "Handover generation is not built yet. This does not mean the night was clear." },
    });
  });

  app.use(express.static(webDir));

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    // body-parser marks client mistakes (bad JSON, too large) with a 4xx status.
    const status = error.status >= 400 && error.status < 500 ? error.status : 500;
    // body-parser errors carry the raw body, which holds guest data, so only 500s log the error.
    if (status === 500) logger.error({ err: error, status }, "request failed");
    else logger.warn({ reason: error.type, status }, "request failed");
    const message =
      error.type === "entity.parse.failed"
        ? "Request body is not valid JSON."
        : status === 500
          ? "Internal error."
          : error.message;
    res.status(status).json({ error: { message } });
  };
  app.use(handleError);

  return app;
}
