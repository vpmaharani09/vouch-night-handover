import type { Request, RequestHandler } from "express";
import type { Logger } from "pino";

export interface RateLimit {
  limit: number;
  windowMs: number;
}

// Every accepted request can cost an LLM call. A reviewer repeating requests stays well inside this.
export const HANDOVER_RATE_LIMIT: RateLimit = { limit: 60, windowMs: 10 * 60 * 1000 };

// Behind Render, the connecting address is a proxy shared by every caller. Cloudflare, which fronts
// Render, sets this header itself, so a caller cannot choose it there.
const caller = (req: Request) => req.get("cf-connecting-ip") ?? req.ip ?? "unknown";

// Counts live in memory, which is enough for the single instance this runs on.
export function rateLimit({ limit, windowMs }: RateLimit): RequestHandler {
  const counts = new Map<string, number>();
  let windowEnds = 0;

  return (req, res, next) => {
    const now = Date.now();
    if (now >= windowEnds) {
      counts.clear();
      windowEnds = now + windowMs;
    }
    const key = caller(req);
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    res.setHeader("RateLimit-Limit", limit);
    res.setHeader("RateLimit-Remaining", Math.max(0, limit - count));
    if (count <= limit) {
      next();
      return;
    }
    const log: Logger = res.locals.logger;
    log.warn({ stage: "validate", reason: "rate_limited" }, "handover rejected");
    res.setHeader("Retry-After", Math.ceil((windowEnds - now) / 1000));
    res.status(429).json({ error: { message: "Too many requests. No handover was generated. Try again later." } });
  };
}
