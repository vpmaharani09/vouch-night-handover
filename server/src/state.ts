import type { Entry } from "./entries.js";
import type { Signal } from "./interpretation.js";
import type { HandoverResponse } from "./response.js";

export interface Step {
  entry: Entry;
  signal: Signal;
  // The room or location this entry names, as written in it.
  place: string | null;
}

const placeOf = ({ entry, place }: Step) => `${entry.room ?? ""} ${place ?? ""}`.toLowerCase();

// Room numbers decide when both sides have one. Otherwise a shared location word is needed.
function samePlace(a: Step, b: Step) {
  const [first, second] = [placeOf(a), placeOf(b)];
  const numbers = (text: string) => text.match(/(?<!\w)\d+(?!\w)/g) ?? [];
  const words = (text: string) => (text.match(/\p{L}{4,}/gu) ?? []).filter((word) => !/^rooms?$/.test(word));
  const [left, right] = numbers(first).length && numbers(second).length ? [numbers(first), numbers(second)] : [words(first), words(second)];
  return left.some((token) => right.includes(token));
}

export function resolveThread(steps: Step[], morningDate: string) {
  const warnings: string[] = [];
  const isTonight = ({ entry }: Step) => entry.morning === null || entry.morning === morningDate;

  // Returns whether the issue is open after this entry. Doubt always leaves it open.
  const apply = (open: boolean | undefined, step: Step, previous: Step[]) => {
    const { entry, signal } = step;
    const markedResolved = entry.kind === "event" && entry.status?.toLowerCase() === "resolved";

    switch (signal) {
      case "reported_done":
        if (entry.kind === "event" && !markedResolved) {
          warnings.push(`${entry.id} reports this as done but is marked "${entry.status}"; kept open.`);
          return true;
        }
        if (open && entry.morning === null) {
          warnings.push(`${entry.id} reports this as done, but its night is unknown; kept open.`);
          return true;
        }
        if (open && !previous.some((earlier) => samePlace(earlier, step))) {
          warnings.push(`${entry.id} reports something as done but does not name the same room or place; kept open.`);
          return true;
        }
        return false;
      case "none":
        // A resolved status on an unrelated entry, such as a check-in, must not close an open issue.
        return open ?? !markedResolved;
      case "assumed_done":
        if (open === false) return false;
        warnings.push(`${entry.id} only assumes this is resolved; nobody confirmed it.`);
        return true;
      case "open":
      case "planned":
        if (markedResolved) warnings.push(`${entry.id} is marked resolved, but its text does not say so; kept open.`);
        return true;
    }
  };

  let open: boolean | undefined;
  let openBefore: boolean | undefined;
  steps.forEach((step, index) => {
    open = apply(open, step, steps.slice(0, index));
    if (!isTonight(step)) openBefore = open;
  });

  let state: HandoverResponse["items"][number]["state"];
  if (open) state = openBefore ? "still_open" : "new_tonight";
  else if (openBefore) state = "newly_resolved";
  else state = openBefore === undefined ? "new_tonight" : "resolved_earlier";

  return {
    state,
    open: open === true,
    reopenedTonight: open === true && openBefore === false && steps.filter((s) => !isTonight(s)).length > 1,
    warnings,
  };
}
