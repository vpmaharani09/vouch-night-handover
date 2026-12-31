import { z } from "zod";

// Loose objects: feeds may carry fields we do not use, and they must not be rejected.
const event = z.looseObject({
  id: z.string().min(1),
  timestamp: z.iso.datetime({ offset: true }),
  type: z.string(),
  room: z.string().nullish(),
  guest: z.string().nullish(),
  description: z.string(),
  status: z.string(),
});

export const handoverRequest = z.looseObject({
  hotel: z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
    timezone: z.string().regex(/^[+-](0\d|1[0-4]):[0-5]\d$/, 'Expected a UTC offset such as "+08:00"'),
  }),
  // Source IDs must be unique, or a reference could point at the wrong entry.
  events: z.array(event).superRefine((events, context) => {
    const seen = new Set<string>();
    events.forEach(({ id }, index) => {
      if (seen.has(id)) {
        context.addIssue({ code: "custom", path: [index, "id"], message: `Duplicate event id "${id}"` });
      }
      seen.add(id);
    });
  }),
  proseText: z.string(),
  morningDate: z.iso.date(),
});

export type HandoverRequest = z.infer<typeof handoverRequest>;
