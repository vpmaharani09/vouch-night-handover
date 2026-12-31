import { createHash } from "node:crypto";
import OpenAI from "openai";
import type { Logger } from "pino";
import type { Entry } from "./entries.js";
import { checkReferences, interpretationSchema, type FailedCheck, type Interpretation } from "./interpretation.js";
import { PROMPT_VERSION, SYSTEM_PROMPT } from "./prompt.js";

const CACHE_LIMIT = 100;

export class LlmError extends Error {
  status = 502;
}

export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

export type Completion = (
  messages: Message[],
  signal: AbortSignal,
) => Promise<{ content: string | null; finishReason: string | null }>;

export const modelFromEnv = (env: Record<string, string | undefined>) => env.DEEPSEEK_MODEL || "deepseek-flash";

export function deepseekCompletion({
  apiKey,
  model,
  baseURL = "https://api.deepseek.com",
}: {
  apiKey: string | undefined;
  model: string;
  baseURL?: string;
}): Completion {
  if (!apiKey) throw new LlmError("DEEPSEEK_API_KEY is not set.");
  // The SDK's own retries would run past the deadline.
  const client = new OpenAI({ apiKey, baseURL, maxRetries: 0 });

  return async (messages, signal) => {
    const response = await client.chat.completions.create(
      {
        model,
        messages,
        response_format: { type: "json_object" },
        reasoning_effort: "none",
        temperature: 0,
        max_tokens: 16_000,
      },
      { signal },
    );
    const choice = response.choices[0];
    return { content: choice?.message.content ?? null, finishReason: choice?.finish_reason ?? null };
  };
}

export interface Result {
  interpretation: Interpretation;
  // Non-empty when the retry still referred to something its sources do not support.
  failedChecks: FailedCheck[];
}

function evaluate(reply: Awaited<ReturnType<Completion>>, entries: Entry[]): Result | { errors: string[] } {
  if (reply.finishReason === "length") return { errors: ["output was truncated; write shorter titles and details"] };
  if (reply.finishReason !== "stop") return { errors: [`output ended with finish_reason "${reply.finishReason}"`] };
  if (!reply.content?.trim()) return { errors: ["output was blank"] };

  let json: unknown;
  try {
    json = JSON.parse(reply.content);
  } catch {
    // The parser's message quotes the output, which holds guest data, so it is not kept.
    return { errors: ["output was not valid JSON"] };
  }

  const parsed = interpretationSchema.safeParse(json);
  if (!parsed.success) {
    return { errors: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`) };
  }
  return { interpretation: parsed.data, failedChecks: checkReferences(parsed.data, entries) };
}

// Races the signal so the deadline holds even if the call underneath ignores it.
async function beforeDeadline<T>(call: Promise<T>, signal: AbortSignal) {
  return Promise.race([
    call,
    new Promise<never>((_resolve, reject) => {
      if (signal.aborted) reject(signal.reason);
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }),
  ]);
}

export function createInterpreter({
  complete,
  model,
  deadlineMs = 60_000,
}: {
  complete: Completion;
  model: string;
  deadlineMs?: number;
}) {
  const cache = new Map<string, Result>();

  return async function interpret(
    { morningDate, entries }: { morningDate: string; entries: Entry[] },
    logger: Logger,
  ): Promise<Result> {
    const content = JSON.stringify({
      morningDate,
      entries: entries.map((entry) => ({
        ...entry,
        morning: entry.morning ?? morningDate,
        undated: entry.morning === null,
      })),
    });
    const key = createHash("sha256").update(JSON.stringify([model, PROMPT_VERSION, content])).digest("hex");
    const log = logger.child({ model, promptVersion: PROMPT_VERSION, inputHash: key.slice(0, 12) });

    const cached = cache.get(key);
    if (cached) {
      log.info("interpretation served from cache");
      return cached;
    }

    const signal = AbortSignal.timeout(deadlineMs);
    let messages: Message[] = [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content },
    ];

    for (let attempt = 1; ; attempt++) {
      const started = Date.now();
      let reply: Awaited<ReturnType<Completion>>;
      try {
        reply = await beforeDeadline(complete(messages, signal), signal);
      } catch (error) {
        // Upstream messages can echo part of the key, so only the status or error name is kept.
        const reason = signal.aborted
          ? `DeepSeek call timed out after ${deadlineMs} ms`
          : error instanceof OpenAI.APIError && error.status
            ? `DeepSeek API error ${error.status}`
            : `DeepSeek call failed (${error instanceof Error ? error.name : "unknown"})`;
        log.error({ attempt, reason }, "interpretation failed");
        throw new LlmError(reason);
      }

      const outcome = evaluate(reply, entries);
      const problems =
        "errors" in outcome ? outcome.errors : outcome.failedChecks.map((c) => `${c.id}: ${c.problem}`);
      const attemptLog = { attempt, durationMs: Date.now() - started, finishReason: reply.finishReason };

      if (problems.length === 0 && !("errors" in outcome)) {
        log.info(attemptLog, "interpretation accepted");
        cache.set(key, outcome);
        if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
        return outcome;
      }

      log.warn({ ...attemptLog, problems }, "interpretation rejected");
      if (attempt === 2) {
        if ("errors" in outcome) throw new LlmError(`DeepSeek output rejected twice: ${problems.join("; ")}`);
        return outcome;
      }

      messages = [
        ...messages,
        ...(reply.content?.trim() ? [{ role: "assistant" as const, content: reply.content }] : []),
        {
          role: "user",
          content: `Your previous output was rejected:\n- ${problems.join("\n- ")}\nReturn the complete corrected json.`,
        },
      ];
    }
  };
}
