import type { Logger } from "pino";
import { statesTimeLimit } from "./checks.js";
import { checkInDeadlines, checkInTimes, departureFindings, formatDate, type Finding } from "./dates.js";
import { prepareEntries, type Entry } from "./entries.js";
import type { UrgencyReason } from "./interpretation.js";
import type { Interpreter, Result } from "./llm.js";
import type { HandoverRequest } from "./request.js";
import { handoverResponse, type HandoverResponse } from "./response.js";
import { resolveThread } from "./state.js";

type Item = HandoverResponse["items"][number];
type Priority = Item["priority"];

const PRIORITY: Record<UrgencyReason, Priority> = {
  guest_blocked: "act",
  legal_deadline: "act",
  occupancy_mismatch: "act",
  money_at_risk_before_departure: "act",
  active_safety_hazard: "act",
  billing_dispute_or_approval: "pending",
  room_unavailable: "pending",
  identity_or_booking_check: "pending",
  guest_welfare: "pending",
  guest_complaint: "pending",
  request_needs_review: "pending",
  minor_fault: "fyi",
  information_only: "fyi",
};
const PRIORITY_ORDER: Priority[] = ["act", "pending", "fyi"];

function priorityOf(reason: UrgencyReason, open: boolean, cited: Entry[]): Priority {
  if (!open) return "fyi";
  // The system's own status outranks the model, so a log cannot talk an unresolved event down to fyi.
  const status = cited.findLast((entry) => entry.kind === "event")?.status?.toLowerCase();
  if (PRIORITY[reason] === "fyi" && status && status !== "resolved") return "pending";
  return PRIORITY[reason];
}

function toSource(entry: Entry, translations: Map<string, string>): HandoverResponse["sources"][string] {
  const night = entry.morning ? `night ending ${entry.morning}` : "night unknown";
  return {
    text: entry.text,
    label: entry.kind === "event" ? (entry.type ?? "event").replaceAll("_", " ") : `night log, ${night}`,
    translation: translations.get(entry.id),
    loggedAt: entry.loggedAt,
    room: entry.room ?? undefined,
  };
}

const verbatimTitle = (cited: Entry[]) => {
  const rooms = [...new Set(cited.flatMap((entry) => entry.room ?? []))];
  const subject = rooms.length > 0 ? `Room ${rooms.join(", ")}: ` : "";
  return `${subject}${cited.length > 1 ? "log entries" : "log entry"} shown as written`;
};
const verbatimDetail = (cited: Entry[]) => cited.map((entry) => entry.text).join("\n\n");

function assemble({ entries, morningDate }: { entries: Entry[]; morningDate: string }, { interpretation, failedChecks }: Result) {
  const drafts: { item: Omit<Item, "id">; first: number }[] = [];
  const warnings: string[] = [];
  const closedEarlier = new Set<string>();
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const inOrder = (ids: Iterable<string>) => {
    const wanted = new Set(ids);
    return entries.filter((entry) => wanted.has(entry.id));
  };
  const add = (item: Omit<Item, "id" | "text">) =>
    drafts.push({
      item: { ...item, text: `${item.title}. ${item.detail}` },
      first: entries.findIndex((entry) => item.refs.includes(entry.id)),
    });

  interpretation.threads.forEach((thread, index) => {
    const failures = failedChecks.filter((check) => check.thread === index);
    const cited = inOrder(thread.entries.map(({ id }) => id));
    if (cited.length === 0) return;

    const unverified = new Set(failures.map(({ id }) => id));
    const steps = cited.map((entry) => {
      const { signal, place } = thread.entries.find(({ id }) => id === entry.id)!;
      return unverified.has(entry.id) ? { entry, signal: "open" as const, place: null } : { entry, signal, place: place ?? null };
    });
    const resolved = resolveThread(steps, morningDate);
    if (resolved.state === "resolved_earlier" && !thread.action && new Set(cited.map((entry) => entry.morning)).size === 1) {
      for (const entry of cited) closedEarlier.add(entry.id);
      return;
    }

    const findings: Finding[] = [];
    if (resolved.open && failures.length === 0) {
      findings.push(departureFindings(thread, cited, entries, interpretation));
      if (thread.checkInRule) {
        findings.push(checkInDeadlines(thread.checkInRule, cited, entries, morningDate));
      } else if (thread.urgencyReason === "legal_deadline") {
        findings.push(checkInTimes(cited, entries));
        if (statesTimeLimit(cited.map((entry) => entry.text))) {
          findings.push({ refs: [], sentences: [], warnings: ["The log states a time limit, but it could not be worked out."] });
        }
      }
    }

    const verbatim = failures.length > 0;
    const title = verbatim ? verbatimTitle(cited) : thread.title;
    const reopened = resolved.reopenedTonight && !/re-?open/i.test(thread.detail) ? ["Reopened tonight after being recorded as done."] : [];
    const unclearDate = findings.find((finding) => finding.unclearDate)?.unclearDate;
    const step = resolved.open && !verbatim ? (thread.action ?? undefined) : undefined;
    const nextStep = step && unclearDate ? `${step.replace(/[.\s]+$/, "")}; the ${unclearDate} is unclear.` : step;
    const action = nextStep ? [`Next step: ${nextStep}`] : [];
    const last = cited.at(-1)!;
    const stale =
      resolved.open && last.morning !== null && last.morning < morningDate
        ? [`Nothing logged about this since the night ending ${formatDate(last.morning)}.`]
        : [];
    const detail = verbatim
      ? verbatimDetail(cited)
      : [thread.detail, ...reopened, ...findings.flatMap((finding) => finding.sentences), ...stale, ...action].join(" ");

    const refs = inOrder([...cited.map(({ id }) => id), ...findings.flatMap((finding) => finding.refs)]).map(({ id }) => id);
    add({ title, detail, nextStep, priority: priorityOf(thread.urgencyReason, resolved.open, cited), state: resolved.state, refs });

    const notes = [...resolved.warnings, ...findings.flatMap((finding) => finding.warnings)];
    if (verbatim) notes.push(`The summary could not be verified, so ${refs.join(", ")} is shown as written.`);
    else if (resolved.open) notes.push(...thread.ambiguities);
    const aboutGuest = ["guest_blocked", "guest_welfare", "guest_complaint"].includes(thread.urgencyReason);
    if (resolved.open && aboutGuest && !cited.some((entry) => entry.room || entry.guest || /\d{2,}/.test(entry.text))) {
      notes.push(`No room or guest is recorded in ${refs.join(", ")}.`);
    }
    warnings.push(...notes.map((note) => `${title}: ${note}`));
  });

  const covered = new Set(drafts.flatMap(({ item }) => item.refs));
  const rejected = new Set(failedChecks.filter(({ code }) => code === "omission_not_allowed").map(({ id }) => id));
  const omitted: HandoverResponse["omitted"] = [];
  for (const entry of entries) {
    if (covered.has(entry.id)) continue;
    const omission = interpretation.omitted.find(({ id }) => id === entry.id);
    if (closedEarlier.has(entry.id)) {
      omitted.push({ ref: entry.id, reason: "routine_closed" });
    } else if (omission && !rejected.has(entry.id)) {
      omitted.push({ ref: entry.id, reason: omission.reason });
    } else {
      const { state, open } = resolveThread([{ entry, signal: "none", place: null }], morningDate);
      const title = verbatimTitle([entry]);
      add({ title, detail: entry.text, priority: open ? "pending" : "fyi", state, refs: [entry.id] });
      warnings.push(`${title}: ${entry.id} could not be sorted automatically, so it is shown as written.`);
    }
  }

  const translations = new Map(interpretation.translations.map(({ id, text }) => [id, text]));
  for (const { id, code } of failedChecks) {
    if (code === "missing_translation") warnings.push(`${id} is not in English and no translation is available.`);
  }
  const inItems = new Set(drafts.flatMap(({ item }) => item.refs));
  for (const entry of entries) {
    if (entry.morning === null && inItems.has(entry.id)) {
      warnings.push(`The night of ${entry.id} cannot be determined; it is treated as part of this shift.`);
    }
  }
  if (drafts.length === 0) {
    warnings.push(`All log entries (${omitted.length}) were omitted as routine or without operational content; check the log if that is unexpected.`);
  }
  if (!entries.some((entry) => entry.morning === morningDate)) {
    warnings.unshift("No entries were logged for this shift; verify the feed before assuming a quiet night.");
  }

  drafts.sort((a, b) => PRIORITY_ORDER.indexOf(a.item.priority) - PRIORITY_ORDER.indexOf(b.item.priority) || a.first - b.first);
  return {
    morningDate,
    items: drafts.map(({ item }, index) => ({ id: `item_${index + 1}`, ...item })),
    sources: Object.fromEntries([...byId].map(([id, entry]) => [id, toSource(entry, translations)])),
    warnings: [...new Set(warnings)],
    omitted,
  };
}

export async function generateHandover(request: HandoverRequest, interpret: Interpreter, logger: Logger): Promise<HandoverResponse> {
  const { morningDate, hotel } = request;
  const started = Date.now();
  const { entries, excludedByCutoff } = prepareEntries(request);
  logger.info({ stage: "prepare", durationMs: Date.now() - started, entryCount: entries.length, excludedByCutoff }, "entries prepared");

  if (entries.length === 0) {
    logger.warn({ stage: "prepare", reason: "nothing_before_cutoff" }, "handover has no input");
    return handoverResponse.parse({
      morningDate,
      items: [],
      sources: {},
      warnings: [
        excludedByCutoff > 0
          ? `All log entries (${excludedByCutoff}) were logged after this morning's cutoff; verify the feed.`
          : "No log entries could be read; verify the feed.",
      ],
      omitted: [],
    });
  }

  const result = await interpret({ morningDate, hotelName: hotel.name, entries }, logger);

  const assembling = Date.now();
  const handover = handoverResponse.parse(assemble({ entries, morningDate }, result));
  const countBy = <T extends string>(values: T[]) =>
    Object.fromEntries([...new Set(values)].map((value) => [value, values.filter((v) => v === value).length]));
  logger.info(
    {
      stage: "assemble",
      durationMs: Date.now() - assembling,
      totalMs: Date.now() - started,
      items: countBy(handover.items.map((item) => item.priority)),
      warningCount: handover.warnings.length,
      omittedCount: handover.omitted.length,
      omittedByReason: countBy(handover.omitted.map((entry) => entry.reason)),
      excludedByCutoff,
      unverified: result.failedChecks.length,
    },
    "handover generated",
  );
  return handover;
}
