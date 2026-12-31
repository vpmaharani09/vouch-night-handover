import type { Entry } from "../src/entries.js";

export function event(id: string, localTime: string, text: string, extra: Partial<Entry> = {}): Entry {
  const [date, time] = localTime.split(" ");
  const next = new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return {
    id,
    kind: "event",
    morning: time <= "07:00" ? date : next,
    text,
    localTime,
    loggedAt: `${date}T${time}:00+08:00`,
    type: "note",
    status: "unresolved",
    ...extra,
  };
}

export const prose = (id: string, morning: string | null, text: string): Entry => ({
  id,
  kind: "prose",
  morning,
  text,
});
