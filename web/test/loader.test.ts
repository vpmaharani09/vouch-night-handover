import { afterEach, describe, expect, it, vi } from "vitest";
import { createLoader, latestMorning, type View } from "../src/loader.js";

const sample = {
  hotel: { name: "Harbour Inn", timezone: "+08:00" },
  events: [{ timestamp: "2026-03-10T23:30:00+08:00" }, { timestamp: "2026-03-12T07:00:00+08:00" }],
  proseText: "",
};
const handover = (morningDate: string) => ({ morningDate, items: [], sources: {}, warnings: [], omitted: [] });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const dateSent = (init?: RequestInit) => JSON.parse(String(init?.body)).morningDate as string;

function setup(fetcher: typeof fetch) {
  const views: View[] = [];
  return { views, load: createLoader(fetcher, (view) => views.push(view)), last: () => views.at(-1)! };
}

afterEach(() => vi.restoreAllMocks());

describe("latestMorning", () => {
  it.each([
    ["2026-03-12T07:00:00+08:00", "2026-03-12"],
    ["2026-03-12T07:01:00+08:00", "2026-03-13"],
    ["2026-03-11T18:00:00Z", "2026-03-12"],
  ])("puts %s in the shift ending %s", (timestamp, morning) => {
    expect(latestMorning({ ...sample, events: [{ timestamp }] })).toBe(morning);
  });
});

describe("loader", () => {
  it("shows loading, then posts the sample for its latest morning", async () => {
    const fetcher = vi.fn<typeof fetch>(async (url) => json(url === "/sample" ? sample : handover("2026-03-12")));
    const { views, load, last } = setup(fetcher);

    await load();

    expect(views[0].status).toBe("loading");
    expect(last()).toMatchObject({ status: "ready", date: "2026-03-12" });
    expect(dateSent(fetcher.mock.calls[1][1])).toBe("2026-03-12");
  });

  it.each(["/sample", "/handover"])("shows failure when %s fails, and recovers on retry", async (failing) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let broken = true;
    const { load, last } = setup(async (url) => {
      if (url === failing && broken) return json({ error: {} }, 502);
      return json(url === "/sample" ? sample : handover("2026-03-12"));
    });

    await load();
    expect(last().status).toBe("failed");

    broken = false;
    await load();
    expect(last()).toMatchObject({ status: "ready", date: "2026-03-12" });
  });

  it("ignores an answer that arrives after the date has changed", async () => {
    const waiting = new Map<string, () => void>();
    const { load, last } = setup((url, init) => {
      if (url === "/sample") return Promise.resolve(json(sample));
      const date = dateSent(init);
      return new Promise((resolve) => waiting.set(date, () => resolve(json(handover(date)))));
    });

    const first = load();
    await vi.waitFor(() => expect(waiting.has("2026-03-12")).toBe(true));
    const second = load("2026-03-11");
    await vi.waitFor(() => expect(waiting.has("2026-03-11")).toBe(true));
    waiting.get("2026-03-11")!();
    await second;
    waiting.get("2026-03-12")!();
    await first;

    expect(last()).toMatchObject({ status: "ready", date: "2026-03-11", handover: { morningDate: "2026-03-11" } });
  });
});
