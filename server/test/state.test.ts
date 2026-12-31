import { describe, expect, it } from "vitest";
import { resolveThread, type Step } from "../src/state.js";
import { event, prose } from "./helpers.js";

const MORNING = "2026-05-29";
const step = (entry: Step["entry"], signal: Step["signal"], place: string | null = null): Step => ({ entry, signal, place });

const leak = step(event("e1", "2026-05-27 01:40", "Leak near room 215."), "open", "room 215");
const fixed = (localTime: string, place = "room 215") =>
  step(event("e2", localTime, "Leak stopped.", { status: "resolved" }), "reported_done", place);

const stateOf = (...steps: Step[]) => resolveThread(steps, MORNING).state;

describe("state", () => {
  it.each<[string, Step[], string]>([
    ["open before, open now", [leak], "still_open"],
    ["open before, closed tonight", [leak, fixed("2026-05-29 00:10")], "newly_resolved"],
    ["new tonight and open", [step(event("n", "2026-05-29 02:00", "x"), "open")], "new_tonight"],
    ["new tonight and closed", [step(event("n", "2026-05-29 02:00", "x", { status: "resolved" }), "none")], "new_tonight"],
    ["closed on an earlier night", [leak, fixed("2026-05-28 00:10")], "resolved_earlier"],
  ])("%s", (_name, steps, state) => {
    expect(stateOf(...steps)).toBe(state);
  });

  it("reopens a closed issue as new tonight and says so", () => {
    const again = step(event("e3", "2026-05-29 03:00", "Leak is back.", { status: "pending" }), "open", "room 215");
    const result = resolveThread([leak, fixed("2026-05-28 00:10"), again], MORNING);

    expect(result).toMatchObject({ state: "new_tonight", open: true, reopenedTonight: true });
  });
});

describe("reopening", () => {
  const routine = (id: string, localTime: string) => step(event(id, localTime, "Checked in.", { status: "resolved" }), "none");
  const problem = step(event("e3", "2026-05-29 03:00", "Lamp broken.", { status: "pending" }), "open");

  it("does not call a problem reopened when it was never open before", () => {
    expect(resolveThread([routine("e1", "2026-05-26 23:00"), routine("e2", "2026-05-28 01:00"), problem], MORNING)).toMatchObject({
      state: "new_tonight",
      reopenedTonight: false,
    });
  });
});

describe("order within one night", () => {
  const reported = step(event("e1", "2026-05-29 01:00", "Lobby lift stuck."), "open", "Lobby lift");
  const fixedEvent = step(event("e2", "2026-05-29 02:00", "Lobby lift fixed.", { status: "resolved" }), "reported_done", "Lobby lift");
  const log = (signal: Step["signal"], id = "p1", morning = MORNING) => step(prose(id, morning, "Lobby lift."), signal, "Lobby lift");

  it.each<[string, Step[]]>([
    ["an open event and a completion in the log", [reported, log("reported_done")]],
    ["a completed event and an open report in the log", [fixedEvent, log("open")]],
  ])("stays open with a warning for %s", (_name, steps) => {
    const result = resolveThread(steps, MORNING);

    expect(result.open).toBe(true);
    expect(result.warnings.join()).toContain("order");
  });

  it("closes when both sources end with a completion", () => {
    expect(resolveThread([reported, fixedEvent, log("reported_done")], MORNING).open).toBe(false);
  });

  it("closes when the log is from a later night", () => {
    const earlier = step(event("e1", "2026-05-28 01:00", "Lobby lift stuck."), "open", "Lobby lift");
    expect(resolveThread([earlier, log("reported_done")], MORNING).state).toBe("newly_resolved");
  });
});

describe("what can close a thread", () => {
  const open = step(prose("p1", "2026-05-27", "Lift in lobby stuck."), "open", "Lift in lobby");

  it.each<[string, Step, string]>([
    ["an assumption", step(prose("p2", MORNING, "应该没事了"), "assumed_done", "Lift in lobby"), "assumes"],
    ["a completion elsewhere", step(prose("p2", MORNING, "Fixed the pool."), "reported_done", "pool"), "same room or place"],
    ["a completion with no place", step(prose("p2", MORNING, "All fixed."), "reported_done"), "same room or place"],
    ["an undated note", step(prose("p2", null, "Lobby lift fixed."), "reported_done", "Lobby lift"), "night"],
    [
      "a completion marked pending",
      step(event("e9", "2026-05-29 01:00", "Lobby lift fixed.", { status: "pending" }), "reported_done", "Lobby lift"),
      "pending",
    ],
    [
      "a resolved status its own text contradicts",
      step(event("e9", "2026-05-29 01:00", "Lobby lift still stuck.", { status: "resolved" }), "open", "Lobby lift"),
      "marked resolved",
    ],
  ])("not %s, and it warns", (_name, last, warning) => {
    const result = resolveThread([open, last], MORNING);

    expect(result.open).toBe(true);
    expect(result.state).toBe("still_open");
    expect(result.warnings.join()).toContain(warning);
    expect(result.warnings.join()).toContain(last.entry.id);
  });

  it("not a planned fix", () => {
    expect(resolveThread([open, step(prose("p2", MORNING, "Vendor booked."), "planned")], MORNING).open).toBe(true);
  });

  it("not a resolved event that says nothing about the issue", () => {
    const checkIn = step(event("e9", "2026-05-29 01:00", "Checked in.", { status: "resolved" }), "none");
    expect(resolveThread([open, checkIn], MORNING).open).toBe(true);
  });

  it("a reported completion at the same place", () => {
    const done = step(prose("p2", MORNING, "Lobby lift repaired."), "reported_done", "Lobby lift");
    expect(resolveThread([open, done], MORNING).state).toBe("newly_resolved");
  });
});
