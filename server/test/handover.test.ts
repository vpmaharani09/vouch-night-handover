import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pino } from "pino";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { createInterpreter, LlmError, type Completion } from "../src/llm.js";

const logLines: Record<string, unknown>[] = [];
const logger = pino({}, { write: (line: string) => logLines.push(JSON.parse(line)) });

// Each request interprets afresh, so one test cannot serve another from the cache.
const complete = vi.fn<Completion>();

let server: Server;
let baseUrl: string;
let webDir: string;
let dataDir: string;

beforeAll(async () => {
  webDir = await mkdtemp(join(tmpdir(), "handover-web-"));
  await writeFile(join(webDir, "index.html"), "<title>placeholder</title>");
  // Filled by the /sample test only, so every /handover test shows it needs no data folder.
  dataDir = join(webDir, "data");
  server = createApp({
    logger,
    webDir,
    dataDir,
    interpret: (input, log) => createInterpreter({ complete, model: "m" })(input, log),
  }).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await rm(webDir, { recursive: true });
});

beforeEach(() => {
  logLines.length = 0;
  complete.mockReset();
});

const hotel = { id: "lumen-sg", name: "Lumen Boutique Hotel", timezone: "+08:00" };

const event = {
  id: "evt_0001",
  timestamp: "2026-05-29T23:14:00+08:00",
  type: "check_in",
  room: "204",
  guest: "Tan Wei Ming",
  description: "Late check-in, smooth.",
  status: "resolved",
};

const emptyRequest = { hotel, events: [], proseText: "", morningDate: "2026-05-30" };

function post(body: unknown, contentType = "application/json") {
  return fetch(`${baseUrl}/handover`, {
    method: "POST",
    headers: { "content-type": contentType },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /handover with an empty feed", () => {
  it("returns no items and a warning", async () => {
    const response = await post(emptyRequest);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      morningDate: "2026-05-30",
      items: [],
      sources: {},
      warnings: ["No input received; verify the feed."],
      omitted: [],
    });
  });

  it("treats whitespace-only prose as empty", async () => {
    const response = await post({ ...emptyRequest, proseText: " \n\t " });

    expect(response.status).toBe(200);
  });

  it("accepts extra fields", async () => {
    const response = await post({
      ...emptyRequest,
      hotel: { ...hotel, rooms: 40 },
      note: "extra",
    });

    expect(response.status).toBe(200);
  });

  it("logs the hotel, the morning and the reason", async () => {
    await post(emptyRequest);

    expect(logLines).toContainEqual(
      expect.objectContaining({ hotelId: "lumen-sg", morningDate: "2026-05-30", reason: "empty_feed" }),
    );
  });
});

const generated = {
  matters: [],
  threads: [
    {
      entries: [{ id: "evt_0001", signal: "reported_done", quote: "Late check-in, smooth.", place: null }],
      action: null,
      urgencyReason: "information_only",
      title: "Room 204 late check-in",
      detail: "The check-in was smooth.",
      relativeDates: [],
      checkInRule: null,
      ambiguities: [],
    },
  ],
  stays: [],
  translations: [],
  omitted: [],
};
const reply = (content: string) => ({ content, finishReason: "stop" });

describe("POST /handover with entries", () => {
  it("returns the handover and logs every stage under the request ID", async () => {
    complete.mockResolvedValueOnce(reply(JSON.stringify(generated)));

    const response = await post({ ...emptyRequest, events: [event] });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.items).toMatchObject([{ priority: "fyi", state: "new_tonight", refs: ["evt_0001"] }]);
    expect(json.sources.evt_0001.text).toBe(event.description);
    const requestId = response.headers.get("x-request-id");
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(logLines.length).toBeGreaterThanOrEqual(3);
    for (const line of logLines) expect(line).toMatchObject({ requestId, hotelId: "lumen-sg", morningDate: "2026-05-30" });
  });

  it.each([
    ["the output is rejected twice", () => complete.mockResolvedValue(reply("not json"))],
    ["the API fails", () => complete.mockRejectedValue(new Error("secret upstream text"))],
    ["the call reports its own error", () => complete.mockRejectedValue(new LlmError("no key"))],
  ])("returns 502 and nothing that looks like a handover when %s", async (_name, arrange) => {
    arrange();
    const response = await post({ ...emptyRequest, events: [event] });
    const json = await response.json();

    expect(response.status).toBe(502);
    expect(Object.keys(json)).toEqual(["error"]);
    expect(json.error.message).toContain("does not mean the night was clear");
    expect(JSON.stringify([json, logLines])).not.toMatch(/secret upstream|Tan Wei Ming/);
    expect(logLines.at(-1)).toMatchObject({ status: 502, hotelId: "lumen-sg", reason: expect.any(String) });
  });

  it("accepts a null room and guest, and keeps an event with an unknown status open", async () => {
    complete.mockResolvedValueOnce(reply(JSON.stringify({ ...generated, threads: [] , omitted: [] })));
    complete.mockResolvedValueOnce(reply(JSON.stringify({ ...generated, threads: [] , omitted: [] })));
    const response = await post({
      ...emptyRequest,
      events: [{ ...event, room: null, guest: null, status: "escalated" }],
    });

    expect(response.status).toBe(200);
    expect((await response.json()).items).toMatchObject([{ priority: "pending", state: "new_tonight" }]);
  });
});

describe("POST /handover rejects bad input", () => {
  it.each([
    ["an impossible morningDate", { ...emptyRequest, morningDate: "2026-02-30" }, "morningDate"],
    ["a morningDate in another format", { ...emptyRequest, morningDate: "30/05/2026" }, "morningDate"],
    ["a missing hotel", { ...emptyRequest, hotel: undefined }, "hotel"],
    ["a numeric hotel id", { ...emptyRequest, hotel: { ...hotel, id: 7 } }, "hotel.id"],
    ["a timezone name", { ...emptyRequest, hotel: { ...hotel, timezone: "Asia/Singapore" } }, "hotel.timezone"],
    ["an impossible offset", { ...emptyRequest, hotel: { ...hotel, timezone: "+25:00" } }, "hotel.timezone"],
    ["events as an object", { ...emptyRequest, events: {} }, "events"],
    ["missing proseText", { ...emptyRequest, proseText: undefined }, "proseText"],
    ["a numeric room", { ...emptyRequest, events: [{ ...event, room: 204 }] }, "events.0.room"],
    ["a missing description", { ...emptyRequest, events: [{ ...event, description: undefined }] }, "events.0.description"],
    ["a timestamp without an offset", { ...emptyRequest, events: [{ ...event, timestamp: "2026-05-29T23:14:00" }] }, "events.0.timestamp"],
    ["an impossible timestamp", { ...emptyRequest, events: [{ ...event, timestamp: "2026-02-30T23:14:00+08:00" }] }, "events.0.timestamp"],
    ["duplicate event ids", { ...emptyRequest, events: [event, event] }, "events.1.id"],
  ])("returns 400 for %s", async (_name, body, path) => {
    const response = await post(body);
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error.issues.map((issue: { path: string }) => issue.path)).toContain(path);
  });

  it("returns 400 with a JSON error for malformed JSON", async () => {
    const response = await post('{"hotel":');
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error.message).toBe("Request body is not valid JSON.");
  });

  it("keeps the request body out of the log when it cannot be parsed", async () => {
    await post('{"guest":"Tan Wei Ming",');

    expect(logLines).toHaveLength(1);
    expect(JSON.stringify(logLines)).not.toContain("Tan Wei Ming");
  });

  it("returns 415 when the body is not sent as JSON", async () => {
    const response = await post(JSON.stringify(emptyRequest), "text/plain");

    expect(response.status).toBe(415);
    expect((await response.json()).error.message).toContain("application/json");
  });

  it("returns 413 with a JSON error for an oversized body", async () => {
    const response = await post({ ...emptyRequest, proseText: "x".repeat(1_100_000) });

    expect(response.status).toBe(413);
    expect((await response.json()).error.message).toEqual(expect.any(String));
  });
});

describe("the web service", () => {
  it("answers GET /health", async () => {
    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("serves the React build", async () => {
    const response = await fetch(`${baseUrl}/`);

    expect(response.status).toBe(200);
    expect(await response.text()).toContain("placeholder");
  });
});

describe("GET /sample", () => {
  it("returns the hotel, events and prose read from the data folder", async () => {
    await mkdir(dataDir);
    await writeFile(join(dataDir, "events.json"), JSON.stringify({ hotel, note: "not sent", events: [event] }));
    await writeFile(join(dataDir, "night-logs.md"), "## Night of 29 May 2026\n- Quiet.");

    const response = await fetch(`${baseUrl}/sample`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ hotel, events: [event], proseText: "## Night of 29 May 2026\n- Quiet." });
  });
});
