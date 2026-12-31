import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { pino } from "pino";
import { afterEach, describe, expect, it } from "vitest";
import { createInterpreter, deepseekCompletion, LlmError } from "../src/llm.js";

const logger = pino({ level: "silent" });
const input = { morningDate: "2026-05-30", hotelName: "H", entries: [] };
let server: Server;

afterEach(() => {
  server.closeAllConnections();
  server.close();
});

async function fakeApi(handler: RequestListener) {
  server = createServer(handler).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("deepseekCompletion", () => {
  it("sends JSON mode, no thinking and temperature 0", async () => {
    let body = "";
    const baseURL = await fakeApi((req, res) => {
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ choices: [{ message: { content: "{}" }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 2 } }));
      });
    });
    const complete = deepseekCompletion({ apiKey: "k", model: "m", baseURL });

    const result = await complete([{ role: "user", content: "json" }], AbortSignal.timeout(1000));

    expect(result).toEqual({ content: "{}", finishReason: "stop", usage: { promptTokens: 5, completionTokens: 2 } });
    expect(JSON.parse(body)).toMatchObject({
      model: "m",
      response_format: { type: "json_object" },
      reasoning_effort: "none",
      temperature: 0,
    });
  });

  // DeepSeek holds a busy connection open with empty lines, so headers arrive but the body does not.
  it("meets the deadline while the server only sends keep-alive lines", async () => {
    const baseURL = await fakeApi((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      const timer = setInterval(() => res.write("\n"), 20);
      res.on("close", () => clearInterval(timer));
    });
    const complete = deepseekCompletion({ apiKey: "k", model: "m", baseURL });

    await expect(createInterpreter({ complete, model: "m", deadlineMs: 200 })(input, logger)).rejects.toThrow(
      "timed out",
    );
  });

  it("reports an API error by status without repeating the upstream message", async () => {
    let calls = 0;
    const baseURL = await fakeApi((_req, res) => {
      calls += 1;
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Your api key: ****abcd is invalid" } }));
    });
    const complete = deepseekCompletion({ apiKey: "k", model: "m", baseURL });

    const failure = await createInterpreter({ complete, model: "m" })(input, logger).catch((error) => error);

    expect(failure).toBeInstanceOf(LlmError);
    expect(failure.message).toContain("401");
    expect(failure.message).not.toContain("abcd");
    expect(calls).toBe(1);
  });

  it("refuses to start without an API key", () => {
    expect(() => deepseekCompletion({ apiKey: "", model: "m" })).toThrow("DEEPSEEK_API_KEY");
  });
});
