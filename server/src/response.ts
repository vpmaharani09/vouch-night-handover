import { z } from "zod";

export const omissionReason = z.enum(["routine_closed", "no_operational_content"]);

const item = z.object({
  id: z.string(),
  title: z.string(),
  detail: z.string(),
  nextStep: z.string().optional(),
  text: z.string(),
  priority: z.enum(["act", "pending", "fyi"]),
  state: z.enum(["still_open", "newly_resolved", "new_tonight", "resolved_earlier"]),
  refs: z.array(z.string()).min(1),
});

const source = z.object({
  text: z.string(),
  label: z.string(),
  translation: z.string().optional(),
  loggedAt: z.string().optional(),
  room: z.string().optional(),
});

export const handoverResponse = z.object({
  morningDate: z.iso.date(),
  items: z.array(item),
  sources: z.record(z.string(), source),
  warnings: z.array(z.string()),
  omitted: z.array(z.object({ ref: z.string(), reason: omissionReason })),
});

export type HandoverResponse = z.infer<typeof handoverResponse>;
