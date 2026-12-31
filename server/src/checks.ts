import { isCheckIn, type Entry } from "./entries.js";
import { assertsApproval, ungroundedFacts, WEEKDAYS } from "./facts.js";
import type { Interpretation, Thread } from "./interpretation.js";
import { DATE } from "./prose.js";

export interface FailedCheck {
  // Where the problem is: a thread, or a single entry.
  thread?: number;
  id?: string;
  code: string;
  // Sent back to the model. It can quote guest data, so it must never be logged.
  detail: string;
}

export interface CheckInput {
  entries: Entry[];
  morningDate: string;
  hotelName: string;
}

const statesNumber = (quote: string, value: number) => new RegExp(`(?<!\\d)${value}(?!\\d)`).test(quote);

const TIME_LIMIT = /\b(?:deadlines?|overdue|past due|time limits?|within \d+)\b/i;
export const statesTimeLimit = (texts: string[]) => texts.some((text) => TIME_LIMIT.test(text));

const RELATIVE_DATE = new RegExp(
  `\\b(?:today|tonight|tomorrow|yesterday|${WEEKDAYS.join("|")}` +
    "|(?:this|next|last|coming) (?:morning|afternoon|evening|night|day|week|weekend|month)" +
    "|in (?:\\d+|an?|one|two|three|a few|a couple of) (?:hour|day|week)s?)\\b",
  "gi",
);
// "Friday 13 March" is a calendar date, so it is removed first.
const relativeWords = (text: string) => text.replace(DATE, " ").match(RELATIVE_DATE) ?? [];

const NOT_DONE = /\b(?:not|never|cannot|unable|yet to|still|nobody|no one)\b|n['’]t\b|\bbelum\b|还没|還沒|尚未|没有|未/iu;
const NO_LONGER = /\b(?:no longer|any ?more)\b/i;
const GUEST = "(?:guests?|callers?|occupants?|customers?|visitors?|tamu)";
const GUEST_CLAIM = new RegExp(
  `\\b${GUEST}\\b[^.!?;\\n]*?(?<!\\b(?:was|were|been) )\\b(?:says?|said|claims?|claimed|told|insists?|insisted|reports?|reported|confirms?|confirmed|mentioned|bilang)\\b` +
    `|according to (?:the )?${GUEST}|客人[^。！？\\n]{0,8}说`,
  "iu",
);
const QUOTED_NOTE = /\b(?:guest|note|message|letter|email)s?\b/i;

// Why the quote is not a report, by staff or whoever did the work, that it was completed.
function whyNotDone({ text, type }: Entry, quote: string) {
  if (NOT_DONE.test(quote) && !NO_LONGER.test(quote)) return "the quote says it is not done";
  if (/^guest[_ -]?(?:message|note|letter|claim)/i.test(type ?? "")) return "it is a message from a guest";
  const start = text.indexOf(quote);
  const before = text.slice(0, start);
  const sentence = before.slice(Math.max(...[...".!?;。！？\n"].map((end) => before.lastIndexOf(end))) + 1) + quote;
  if (GUEST_CLAIM.test(sentence)) return "it is what a guest says";
  const insideQuotes = (before.match(/["“”]/g) ?? []).length % 2 === 1;
  return insideQuotes && QUOTED_NOTE.test(before) ? "it is part of a note that was handed in" : undefined;
}

const NIGHTS = "(?:nights?|malam|晚|夜)";
// A stay is only used when the check-in entry itself gives the number of nights.
export const statesStay = (entry: Entry, { quote, nights }: Interpretation["stays"][number]) =>
  isCheckIn(entry) && entry.text.includes(quote) && new RegExp(`(?<!\\d)${nights}[\\s-]*${NIGHTS}`, "i").test(quote);

export function mentionsRoom({ room, text }: Entry, wanted: string) {
  // "USD 16" is an amount, not room 16.
  const withoutAmounts = text.replaceAll(/(?:\b[A-Z]{3}\s?|[$€£¥₹])\d[\d,.]*/g, " ");
  return room === wanted || withoutAmounts.split(/[^\w]+/).includes(wanted);
}

function checkThread(thread: Thread, index: number, sources: Map<string, Entry>, translations: Map<string, string>, input: CheckInput) {
  const failed: FailedCheck[] = [];
  const fail = (code: string, detail: string, id?: string) => failed.push({ thread: index, id, code, detail });
  const cited = thread.entries.flatMap(({ id }) => sources.get(id) ?? []);
  const checkQuote = (id: string, quote: string, field: string) => {
    if (!cited.some((entry) => entry.id === id)) fail("unknown_id", `${field} uses ID "${id}", which is not in this thread`);
    else if (!sources.get(id)!.text.includes(quote)) fail("quote_not_in_source", `the ${field} quote is not an exact substring of ${id}`, id);
  };

  for (const { id, signal, quote, place } of thread.entries) {
    const entry = sources.get(id);
    if (!entry) {
      fail("unknown_id", `there is no entry with ID "${id}"`);
      continue;
    }
    if (quote) checkQuote(id, quote, "signal");
    else if (signal !== "none") fail("missing_quote", `signal "${signal}" for ${id} has no quote`, id);
    const problem = signal === "reported_done" && quote ? whyNotDone(entry, quote) : undefined;
    if (problem) fail("not_a_completion", `${id} cannot be "reported_done": ${problem}; use "open" or "none"`, id);
    // The place only links entries, so its words are checked one by one rather than as a phrase.
    const known = `${entry.text} ${entry.room ? `room ${entry.room}` : ""}`.toLowerCase();
    if (place && !(place.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).every((word) => known.includes(word))) {
      fail("place_not_in_source", `the place for ${id} uses words that are not in that entry`, id);
    }
  }
  // Entries that say nothing about the issue are background. They need a room or guest in common to belong here.
  for (const { id, signal } of thread.entries) {
    const entry = sources.get(id);
    if (signal !== "none" || !entry?.room || cited.length < 2) continue;
    const related = cited.some(
      (other) => other !== entry && (mentionsRoom(other, entry.room!) || (entry.guest && other.guest === entry.guest)),
    );
    if (!related) fail("unrelated_entry", `${id} shares no room or guest with "${thread.title}"; remove it from that thread`);
  }
  for (const { id, quote } of thread.relativeDates) checkQuote(id, quote, "relative date");

  const action = (thread.action ?? "").replace(DATE, " ").toLowerCase();
  // The listed quotes cover languages the word list does not.
  const repeated = [...relativeWords(action), ...thread.relativeDates.map(({ quote }) => quote).filter((quote) => action.includes(quote.toLowerCase()))];
  if (repeated.length > 0) {
    fail("relative_date_in_action", `the action of "${thread.title}" says "${repeated[0]}"; leave the date out, for example "before checkout"`);
  }
  // A date that is not listed cannot be worked out, so the reader would have to guess it.
  const listed = thread.relativeDates.map(({ id, quote }) => `${quote} ${translations.get(id) ?? ""}`).join(" ").toLowerCase();
  for (const word of relativeWords(`${thread.title}. ${thread.detail}`)) {
    if ((word.toLowerCase() === "tomorrow" || WEEKDAYS.includes(word.toLowerCase())) && !listed.includes(word.toLowerCase())) {
      fail("unlisted_relative_date", `the text of "${thread.title}" says "${word}"; list its exact words from the entry in relativeDates`);
    }
  }

  const rule = thread.checkInRule;
  if (rule) {
    checkQuote(rule.id, rule.quote, "check-in rule");
    if (!statesNumber(rule.quote, rule.hours)) {
      fail("ungrounded_rule", `the check-in rule quote does not state ${rule.hours} hours`, rule.id);
    }
    for (const room of rule.rooms) {
      if (!cited.some((entry) => mentionsRoom(entry, room))) fail("ungrounded_rule", `room ${room} is not named in this thread`);
    }
  }

  const evidence = {
    cited,
    translations: cited.flatMap(({ id }) => translations.get(id) ?? []),
    everyone: input.entries,
    hotelName: input.hotelName,
  };
  // Checked one by one because a capital letter after a full stop is not treated as a name.
  for (const text of [thread.title, thread.detail, thread.action ?? "", ...thread.ambiguities]) {
    const missing = ungroundedFacts(text, evidence);
    if (missing.length > 0) {
      fail("ungrounded", `"${thread.title}" states ${missing.join(", ")}, which the entries in this thread do not say`);
    }
    const said = [...cited.map((entry) => entry.text), ...evidence.translations];
    if (thread.urgencyReason === "legal_deadline" && statesTimeLimit([text]) && !statesTimeLimit(said)) {
      fail("implied_deadline", `"${thread.title}" mentions a deadline or time limit, but no entry in this thread states one`);
    }
    const reported = said.some(assertsApproval);
    if (assertsApproval(text) && (!reported || thread.urgencyReason === "request_needs_review")) {
      fail("stated_as_approved", `"${thread.title}" states an approval that no entry reports; word it as a decision to make`);
    }
  }
  return failed;
}

export function checkInterpretation(interpretation: Interpretation, input: CheckInput): FailedCheck[] {
  const sources = new Map(input.entries.map((entry) => [entry.id, entry]));
  const translations = new Map(interpretation.translations.map(({ id, text }) => [id, text]));
  const failed = interpretation.threads.flatMap((thread, index) => checkThread(thread, index, sources, translations, input));
  const fail = (id: string, code: string, detail: string) => failed.push({ id, code, detail });

  const inThread = new Set(interpretation.threads.flatMap((thread) => thread.entries.map((entry) => entry.id)));
  for (const { id, reason, quote } of interpretation.omitted) {
    const entry = sources.get(id);
    if (!entry) {
      fail(id, "unknown_id", `omitted uses ID "${id}", which does not exist`);
    } else if (inThread.has(id)) {
      // A check-in is often routine in itself and also the start of a deadline. The thread wins.
      const background = interpretation.threads.every((thread) => thread.entries.every((e) => e.id !== id || e.signal === "none"));
      const fix = background ? "remove it from the threads, where it says nothing about the issue" : "remove it from omitted";
      if (!isCheckIn(entry)) fail(id, "omitted_and_used", `${id} is in a thread and also in omitted; ${fix}`);
    } else if (reason === "no_operational_content") {
      if (entry.kind === "event" || /\d/.test(entry.text)) {
        fail(id, "omission_not_allowed", `${id} is an event or contains a digit, so it cannot be no_operational_content; use routine_closed with an exact quote if it reports something finished on an earlier night, otherwise give it a thread`);
      } else if (interpretation.matters.some((matter) => matter.id === id && matter.labels.length > 0)) {
        fail(id, "omission_not_allowed", `you listed a matter for ${id}, so it cannot be no_operational_content; give that matter a thread`);
      }
    } else if (entry.morning === null || entry.morning >= input.morningDate) {
      fail(id, "omission_not_allowed", `${id} is from tonight or undated, so it cannot be routine_closed; give it a thread`);
    } else if (entry.kind === "event" && entry.status?.toLowerCase() !== "resolved") {
      fail(id, "omission_not_allowed", `${id} has status "${entry.status}", so it cannot be routine_closed; give it a thread`);
    } else if (entry.kind === "prose" && !(quote && entry.text.includes(quote) && !whyNotDone(entry, quote))) {
      fail(id, "omission_not_allowed", `${id} needs an exact quote stating that the matter was completed, or a thread`);
    }
  }

  const omitted = new Set(interpretation.omitted.map(({ id }) => id));
  for (const { id, text } of input.entries) {
    if (!inThread.has(id) && !omitted.has(id)) fail(id, "not_covered", `${id} is in no thread and not in omitted`);
    // Any letter outside the Latin script means the entry is not English.
    if (/(?!\p{Script=Latin})\p{L}/u.test(text) && !translations.has(id)) {
      fail(id, "missing_translation", `${id} is not in English and has no translation`);
    }
  }
  for (const id of translations.keys()) if (!sources.has(id)) fail(id, "unknown_id", `translations uses ID "${id}", which does not exist`);
  return failed;
}
