import { z } from "zod";
import type { Entry } from "./entries.js";
import { omissionReason } from "./response.js";

const signal = z.enum(["reported_done", "assumed_done", "planned", "open", "none"]);

export const urgencyReason = z.enum([
  "guest_blocked",
  "legal_deadline",
  "occupancy_mismatch",
  "money_at_risk_before_departure",
  "active_safety_hazard",
  "billing_dispute_or_approval",
  "room_unavailable",
  "identity_or_booking_check",
  "guest_welfare",
  "guest_complaint",
  "request_needs_review",
  "minor_fault",
  "information_only",
]);

export const interpretationSchema = z.object({
  threads: z.array(
    z.object({
      entries: z.array(z.object({ id: z.string(), signal, quote: z.string().nullish() })).min(1),
      urgencyReason,
      title: z.string().min(1),
      detail: z.string().min(1),
      ambiguities: z.array(z.string()),
    }),
  ),
  translations: z.array(z.object({ id: z.string(), text: z.string().min(1) })),
  omitted: z.array(z.object({ id: z.string(), reason: omissionReason })),
});

export type Interpretation = z.infer<typeof interpretationSchema>;

export interface FailedCheck {
  id: string;
  problem: string;
}

export function checkReferences(interpretation: Interpretation, entries: Entry[]) {
  const sources = new Map(entries.map((entry) => [entry.id, entry.text]));
  const failed: FailedCheck[] = [];
  const unknown = (id: string) => {
    if (sources.has(id)) return false;
    failed.push({ id, problem: "unknown ID" });
    return true;
  };

  for (const thread of interpretation.threads) {
    for (const { id, signal, quote } of thread.entries) {
      if (unknown(id)) continue;
      if (!quote) {
        if (signal !== "none") failed.push({ id, problem: `signal "${signal}" has no quote` });
      } else if (!sources.get(id)!.includes(quote)) {
        failed.push({ id, problem: "quote is not an exact substring of the entry text" });
      }
    }
  }
  for (const { id } of [...interpretation.translations, ...interpretation.omitted]) unknown(id);
  return failed;
}
