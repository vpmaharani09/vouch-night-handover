import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { pino } from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { HANDOVER_RATE_LIMIT, type RateLimit } from "../src/rate-limit.js";

const servers: Server[] = [];

async function start(handoverLimit?: RateLimit) {
  const server = createApp({
    logger: pino({ level: "silent" }),
    webDir: tmpdir(),
    dataDir: tmpdir(),
    interpret: async () => {
      throw new Error("not used");
    },
    handoverLimit,
  }).listen(0);
  servers.push(server);
  await new Promise((resolve) => server.once("listening", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const empty = JSON.stringify({ hotel: { id: "h", name: "H", timezone: "+08:00" }, events: [], proseText: "", morningDate: "2026-03-12" });
const post = (url: string, body = empty, headers: Record<string, string> = {}) =>
  fetch(`${url}/handover`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });
const from = (ip: string) => ({ "cf-connecting-ip": ip });

afterEach(() => {
  vi.useRealTimers();
  for (const server of servers.splice(0)) server.close();
});

describe("POST /handover limits", () => {
  it("rejects a body over 1 MB with 413", async () => {
    const response = await post(await start(), JSON.stringify({ proseText: "a".repeat(1_100_000) }));

    expect(response.status).toBe(413);
  });

  it("leaves room for a reviewer to repeat requests", () => {
    expect(HANDOVER_RATE_LIMIT.limit / (HANDOVER_RATE_LIMIT.windowMs / 60_000)).toBeGreaterThanOrEqual(5);
    expect(HANDOVER_RATE_LIMIT.limit).toBeGreaterThanOrEqual(30);
  });

  it("answers 429 with a wait time once one caller passes the limit, without blocking others", async () => {
    const url = await start({ limit: 2, windowMs: 60_000 });

    expect((await post(url, empty, from("203.0.113.1"))).status).toBe(200);
    expect((await post(url, empty, from("203.0.113.1"))).status).toBe(200);
    const limited = await post(url, empty, from("203.0.113.1"));

    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(limited.headers.get("x-request-id")).toBeTruthy();
    expect((await limited.json()).error.message).toContain("No handover was generated");
    expect((await post(url, empty, from("203.0.113.2"))).status).toBe(200);
  });

  it("ignores X-Forwarded-For, which a caller can set", async () => {
    const url = await start({ limit: 1, windowMs: 60_000 });
    await post(url, empty, { "x-forwarded-for": "198.51.100.1" });

    expect((await post(url, empty, { "x-forwarded-for": "198.51.100.2" })).status).toBe(429);
  });

  it("allows the caller again in the next window", async () => {
    const url = await start({ limit: 1, windowMs: 60_000 });
    vi.useFakeTimers({ toFake: ["Date"] });
    await post(url);
    expect((await post(url)).status).toBe(429);

    vi.advanceTimersByTime(60_000);

    expect((await post(url)).status).toBe(200);
  });

  it("does not limit the health check", async () => {
    const url = await start({ limit: 1, windowMs: 60_000 });
    await post(url);

    expect((await fetch(`${url}/health`)).status).toBe(200);
  });
});
