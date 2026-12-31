import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Page } from "../src/components.js";
import type { Handover, View } from "../src/loader.js";

const sample = { hotel: { name: "Harbour Inn", timezone: "+08:00" }, events: [], proseText: "" };
const html = '<img src=x onerror="alert(1)">\n<b>bold</b>';

const handover: Handover = {
  morningDate: "2026-03-12",
  items: [
    {
      id: "item_1",
      title: "Safe jammed",
      detail: "A safe will not open.",
      text: "Safe jammed. A safe will not open.",
      priority: "act",
      state: "still_open",
      refs: ["e1"],
    },
  ],
  sources: { e1: { text: html, label: "note", translation: html, loggedAt: "2026-03-11T18:30:00Z", room: "12" } },
  warnings: ["The date is unclear."],
  omitted: [],
};

const ready = (data: Handover): View => ({ status: "ready", sample, date: data.morningDate, handover: data });
const render = (view: View, openId: string | null = null) =>
  renderToStaticMarkup(<Page view={view} openId={openId} onToggle={() => {}} onDate={() => {}} onRetry={() => {}} />);

describe("page", () => {
  it("announces loading and hides sections", () => {
    const page = render({ status: "loading", sample, date: "2026-03-12" });

    expect(page).toContain('role="status"');
    expect(page).toContain("Preparing the handover");
    expect(page).not.toContain("Act now");
  });

  it("says a failure does not mean a clear night, and offers a retry", () => {
    const page = render({ status: "failed" });

    expect(page).toContain('role="alert"');
    expect(page).toContain("This does not mean the night was clear.");
    expect(page).toContain("Try again");
    expect(page).not.toContain("No items");
  });

  it("warns about an empty feed instead of showing empty sections", () => {
    const page = render(ready({ ...handover, items: [], sources: {} }));

    expect(page).toContain("No input received; verify the feed.");
    expect(page).not.toContain("No items");
  });

  it("shows sources only for the open item", () => {
    expect(render(ready(handover))).not.toContain("Machine translation");

    const page = render(ready(handover), "item_1");
    expect(page).toContain('aria-expanded="true"');
    expect(page).toContain("e1 · 12 Mar 2026, 02:30 · Room 12");
    expect(page).toContain("Machine translation");
  });

  it("renders HTML in source text as plain text", () => {
    const page = render(ready(handover), "item_1");

    expect(page).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;\n&lt;b&gt;bold&lt;/b&gt;");
    expect(page).not.toContain("<img");
    expect(page).not.toContain("<b>");
  });
});
