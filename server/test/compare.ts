import { readFileSync } from "node:fs";
import { join } from "node:path";
import { prepareEntries } from "../src/entries.js";
import { handoverRequest, type HandoverRequest } from "../src/request.js";
import type { HandoverResponse } from "../src/response.js";

interface ExpectedItem {
  topic: string;
  priority: string;
  state: string;
  events: string[];
  prose: string[];
}
interface ExpectedDay {
  items: ExpectedItem[];
  omitted: { reason: string; event?: string; prose?: string }[];
}

// npm runs both the tests and the eval from server/.
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

export function sampleRequest(morningDate: string): HandoverRequest {
  const { hotel, events } = JSON.parse(read("../data/events.json"));
  return handoverRequest.parse({ hotel, events, proseText: read("../data/night-logs.md"), morningDate });
}

export function compareWithFixture(handover: HandoverResponse, request: HandoverRequest): string[] {
  const expected: ExpectedDay = JSON.parse(read("test/fixtures/expected-handover.json"))[handover.morningDate];
  // Phrases are looked up in the original sample, whose excerpt IDs also hold for reworded copies.
  const { entries } = prepareEntries(sampleRequest(request.morningDate));
  const proseId = (phrase: string) => entries.find((e) => e.kind === "prose" && e.text.includes(phrase))!.id;
  const refsOf = (item: ExpectedItem) => [...item.events, ...item.prose.map(proseId)].sort();
  const differences: string[] = [];
  const unmatched = new Set(handover.items);

  // Exact matches first, so a merged or split item cannot take another item's match.
  const pairs = expected.items.map((item) => {
    const refs = refsOf(item).join();
    const match = [...unmatched].find((actual) => [...actual.refs].sort().join() === refs);
    if (match) unmatched.delete(match);
    return { item, match };
  });

  for (const { item, match } of pairs) {
    const refs = refsOf(item);
    let actual = match;
    if (!actual) {
      const overlap = (refsActual: string[]) => refsActual.filter((ref) => refs.includes(ref)).length;
      actual = [...unmatched].sort((a, b) => overlap(b.refs) - overlap(a.refs))[0];
      if (!actual || overlap(actual.refs) === 0) {
        differences.push(`${item.topic}: no separate item`);
        continue;
      }
      unmatched.delete(actual);
      const missing = refs.filter((ref) => !actual!.refs.includes(ref));
      const extra = actual.refs.filter((ref) => !refs.includes(ref));
      differences.push(`${item.topic}: refs missing [${missing}] extra [${extra}]`);
    }
    if (actual.priority !== item.priority) differences.push(`${item.topic}: priority ${actual.priority}, expected ${item.priority}`);
    if (actual.state !== item.state) differences.push(`${item.topic}: state ${actual.state}, expected ${item.state}`);
  }
  for (const item of unmatched) differences.push(`unexpected item: ${item.title} [${item.refs}]`);

  const wanted = expected.omitted.map((o) => `${o.event ?? proseId(o.prose!)} ${o.reason}`);
  const actual = handover.omitted.map((o) => `${o.ref} ${o.reason}`);
  for (const line of wanted) if (!actual.includes(line)) differences.push(`not omitted: ${line}`);
  for (const line of actual) if (!wanted.includes(line)) differences.push(`unexpectedly omitted: ${line}`);
  return differences;
}
