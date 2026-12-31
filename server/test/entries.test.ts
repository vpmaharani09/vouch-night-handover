import { describe, expect, it } from "vitest";
import { prepareEntries } from "../src/entries.js";

const event = (id: string, timestamp: string) => ({
  id,
  timestamp,
  type: "note",
  room: null,
  guest: null,
  description: `description of ${id}`,
  status: "pending",
});

const request = (events: ReturnType<typeof event>[], proseText = "") => ({
  hotel: { id: "h", name: "H", timezone: "+08:00" },
  events,
  proseText,
  morningDate: "2026-05-29",
});

describe("prepareEntries", () => {
  it("drops events and nights after the cutoff and counts them", () => {
    const log = "## Night of 28 May 2026\nkept\n\n## Night of 29 May 2026\nlater";
    const result = prepareEntries(
      request([event("a", "2026-05-29T07:00:00+08:00"), event("b", "2026-05-29T07:01:00+08:00")], log),
    );

    expect(result.entries.map((e) => e.text)).toEqual(["description of a", "kept"]);
    expect(result.excludedByCutoff).toBe(2);
    expect(JSON.stringify(result.entries)).not.toContain("later");
  });

  it("assigns each event to the morning that ends its shift in hotel time", () => {
    const { entries } = prepareEntries(
      request([
        event("late", "2026-05-27T23:30:00+08:00"),
        event("seven", "2026-05-28T07:00:00+08:00"),
        event("utc", "2026-05-27T23:30:00Z"),
      ]),
    );

    expect(entries.map((e) => [e.id, e.morning])).toEqual([
      ["late", "2026-05-28"],
      ["seven", "2026-05-28"],
      ["utc", "2026-05-29"],
    ]);
  });

  it("keeps undated prose without a night", () => {
    const { entries } = prepareEntries(request([], "no heading"));

    expect(entries).toMatchObject([{ kind: "prose", morning: null }]);
  });

  it("never gives prose the same ID as an event", () => {
    const { entries } = prepareEntries(request([event("prose_001", "2026-05-28T01:00:00+08:00")], "x"));

    expect(new Set(entries.map((e) => e.id)).size).toBe(2);
  });
});
