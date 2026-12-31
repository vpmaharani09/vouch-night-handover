import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { splitProse } from "../src/prose.js";

const sample = readFileSync(new URL("../../data/night-logs.md", import.meta.url), "utf8");
const fixture = JSON.parse(readFileSync(new URL("./fixtures/expected-handover.json", import.meta.url), "utf8"));

const mornings = (text: string, morningDate = "2026-05-30") => splitProse(text, morningDate).map((e) => e.morning);
const texts = (text: string) => splitProse(text, "2026-05-30").map((e) => e.text);

describe("splitProse on the sample", () => {
  const excerpts = splitProse(sample, "2026-05-30");

  it("keeps every excerpt verbatim", () => {
    for (const excerpt of excerpts) expect(sample).toContain(excerpt.text);
  });

  it("puts each expected prose entry in exactly one excerpt", () => {
    const day = fixture["2026-05-30"];
    const anchors: string[] = [
      ...day.items.flatMap((i: { prose: string[] }) => i.prose),
      ...day.omitted.flatMap((o: { prose?: string }) => o.prose ?? []),
    ];
    for (const anchor of anchors) expect(excerpts.filter((e) => e.text.includes(anchor))).toHaveLength(1);
    expect(excerpts).toHaveLength(12);
  });

  it("dates the relief night from its heading and leaves the intro note undated", () => {
    expect(excerpts[0].morning).toBeNull();
    expect(new Set(excerpts.slice(1).map((e) => e.morning))).toEqual(new Set(["2026-05-28"]));
  });

  it("does not turn headings or dividers into entries", () => {
    expect(excerpts.some((e) => /^(#|---)/.test(e.text))).toBe(false);
  });
});

describe("splitProse structure", () => {
  it("splits bullets, numbered items and paragraphs, keeping wrapped and nested lines", () => {
    const log = "First paragraph\nsecond line\n\n- one\n  wrapped\n  - nested\n* two\n1. three\nlazy line\n\nLast.";

    expect(texts(log)).toEqual([
      "First paragraph\nsecond line",
      "- one\n  wrapped\n  - nested",
      "* two",
      "1. three\nlazy line",
      "Last.",
    ]);
  });

  it("starts a bullet without a blank line before it", () => {
    expect(texts("Notes:\n- one")).toEqual(["Notes:", "- one"]);
  });

  it("keeps CRLF text verbatim", () => {
    expect(texts("one\r\ntwo\r\n\r\nthree\r\n")).toEqual(["one\r\ntwo", "three"]);
  });

  it("keeps a blockquote together", () => {
    expect(texts("> a\n> b\nplain")).toEqual(["> a\n> b", "plain"]);
  });

  it("gives the same IDs for the same input", () => {
    expect(splitProse(sample, "2026-05-30").map((e) => e.id)).toEqual(
      splitProse(sample, "2026-05-30").map((e) => e.id),
    );
    expect(splitProse("a\n\nb", "2026-05-30").map((e) => e.id)).toEqual(["prose_001", "prose_002"]);
  });
});

describe("splitProse night headings", () => {
  it.each([
    ["## Night of 27 May 2026\nx", "2026-05-28"],
    ["## Morning of 28 May 2026\nx", "2026-05-28"],
    ["## Night of May 27, 2026\nx", "2026-05-28"],
    ["## Night shift 2026-05-27\nx", "2026-05-28"],
    ["## Night of Wed 27 May\nx", "2026-05-28"],
    ["## 27 May 2026 to 28 May 2026\nx", "2026-05-28"],
    ["## Night of Wed 31 Dec → Thu 1 Jan\nx", "2026-01-01"],
    ["## Night of 27-28 May 2026\nx", "2026-05-28"],
    ["## Night of 27 – 28 May 2026\nx", "2026-05-28"],
    ["## Night 27/28 May 2026\nx", "2026-05-28"],
    ["## Night of May 27-28, 2026\nx", "2026-05-28"],
    ["## Night of Wed 27 - Thu 28 May 2026\nx", "2026-05-28"],
    ["## Night 23:00-07:00, 27 May 2026\nx", "2026-05-28"],
    ["## Night of 27-28/05/2026\nx", "2026-05-28"],
    ["## Night of 29/05/2026\nx", "2026-05-30"],
    ["## Morning of 30/05/2026\nx", "2026-05-30"],
    ["## 29/05/2026 - 30/05/2026\nx", "2026-05-30"],
  ])("reads %j", (log, morning) => {
    expect(mornings(log)).toEqual([morning]);
  });

  it.each([
    ["no year and no weekday", "## Night of 27 May\nx"],
    ["a weekday that fits no nearby year", "## Night of Sun 27 May\nx"],
    ["a single date that is neither night nor morning", "## 27 May 2026\nx"],
    ["two dates that are not consecutive", "## 24 May 2026 → 28 May 2026\nx"],
    ["a range that is longer than one night", "## Night of 24-28 May 2026\nx"],
    ["another day number it cannot place", "## Night of 27 (and part of 28 May 2026)\nx"],
    ["a month that does not exist", "## Night of 05/30/2026\nx"],
    ["an impossible date", "## Night of 30 February 2026\nx"],
    ["no date", "## Night of Tuesday\nx"],
  ])("leaves the night undated for %s", (_name, log) => {
    expect(mornings(log)).toEqual([null]);
  });

  it("keeps the night under a deeper heading and resets it at the same level", () => {
    const log = "## Night of 27 May 2026\na\n\n### Rooms\nb\n\n## Other notes\nc";

    expect(mornings(log)).toEqual(["2026-05-28", "2026-05-28", null]);
  });
});
