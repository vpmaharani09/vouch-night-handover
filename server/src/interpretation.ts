import { z } from "zod";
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

const thread = z.object({
  entries: z
    .array(z.object({ id: z.string(), signal, quote: z.string().nullish(), place: z.string().nullish() }))
    .min(1),
  action: z.string().nullish(),
  urgencyReason,
  title: z.string().min(1),
  detail: z.string().min(1),
  relativeDates: z.array(
    z.object({
      id: z.string(),
      quote: z.string().min(1),
      kind: z.enum(["next_day", "coming_weekday", "clear", "unclear"]),
      about: z.enum(["departure", "other"]),
    }),
  ),
  checkInRule: z
    .object({ id: z.string(), quote: z.string().min(1), hours: z.number().positive(), rooms: z.array(z.string()) })
    .nullish(),
  ambiguities: z.array(z.string()),
});

export const interpretationSchema = z.object({
  // Listed before the threads so that the model separates matters before it groups entries.
  matters: z.array(z.object({ id: z.string(), labels: z.array(z.string()) })),
  threads: z.array(thread),
  stays: z.array(z.object({ id: z.string(), quote: z.string().min(1), nights: z.number().int().positive() })),
  translations: z.array(z.object({ id: z.string(), text: z.string().min(1) })),
  omitted: z.array(z.object({ id: z.string(), reason: omissionReason, quote: z.string().nullish() })),
});

export type Signal = z.infer<typeof signal>;
export type UrgencyReason = z.infer<typeof urgencyReason>;
export type Thread = z.infer<typeof thread>;
export type Interpretation = z.infer<typeof interpretationSchema>;
