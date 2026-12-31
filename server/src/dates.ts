import { mentionsRoom, statesStay } from "./checks.js";
import { isCheckIn, type Entry } from "./entries.js";
import { WEEKDAYS } from "./facts.js";
import type { Interpretation, Thread } from "./interpretation.js";
import { DATE } from "./prose.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// Hotel-local times are handled as if they were UTC, so no step can apply an offset twice.
const parse = (localTime: string) => Date.parse(`${localTime.replace(" ", "T")}Z`);
const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);

export const formatDate = (date: string | number) =>
  new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const formatTime = (time: number) => `${formatDate(time)}, ${new Date(time).toISOString().slice(11, 16)}`;

export interface Finding {
  refs: string[];
  sentences: string[];
  warnings: string[];
  // Added to the next step, which must not leave the reader to guess the date.
  unclearDate?: string;
}

// The guest in question had already checked in when the room was first mentioned.
function checkInFor(room: string, cited: Entry[], entries: Entry[]) {
  const firstMention = entries.findIndex((entry) => cited.includes(entry) && mentionsRoom(entry, room));
  return entries.slice(0, firstMention + 1).findLast((entry) => entry.room === room && isCheckIn(entry));
}

// Without a stated rule only the check-in time is given, so that no deadline is suggested.
export function checkInTimes(cited: Entry[], entries: Entry[]): Finding {
  const rooms = new Set(entries.filter(isCheckIn).flatMap((entry) => entry.room ?? []));
  const checkIns = [...rooms].flatMap((room) => checkInFor(room, cited, entries) ?? []);
  return {
    refs: checkIns.map((entry) => entry.id),
    sentences: checkIns.map((entry) => `Room ${entry.room} checked in on ${formatTime(parse(entry.localTime!))}.`),
    warnings: [],
  };
}

export function checkInDeadlines(rule: NonNullable<Thread["checkInRule"]>, cited: Entry[], entries: Entry[], morningDate: string): Finding {
  const finding: Finding = { refs: [], sentences: [], warnings: [] };
  const cutoff = parse(`${morningDate} 07:00`);
  const unknown: string[] = [];

  for (const room of new Set(rule.rooms)) {
    const checkIn = checkInFor(room, cited, entries);
    if (!checkIn?.localTime) {
      unknown.push(room);
      continue;
    }
    const checkedIn = parse(checkIn.localTime);
    const deadline = checkedIn + rule.hours * HOUR_MS;
    finding.refs.push(checkIn.id);
    finding.sentences.push(
      `Room ${room} checked in on ${formatTime(checkedIn)}, so its ${rule.hours}-hour deadline ` +
        (deadline <= cutoff ? `passed on ${formatTime(deadline)}.` : `is ${formatTime(deadline)}.`),
    );
  }
  if (unknown.length > 0) {
    finding.warnings.push(
      `No check-in event for room ${unknown.join(", ")}, so the ${rule.hours}-hour deadline in ${rule.id} cannot be worked out there.`,
    );
  }
  return finding;
}

// The stay booked for the same room, and for the same guest where both are named.
function bookedStay(cited: Entry[], entries: Entry[], stays: Interpretation["stays"]) {
  const last = Math.max(...cited.map((entry) => entries.indexOf(entry)));
  for (const entry of entries.slice(0, last + 1).reverse()) {
    const stay = stays.find((candidate) => candidate.id === entry.id && statesStay(entry, candidate));
    if (!stay || !entry.room || !entry.morning) continue;
    const match = cited.some((c) => mentionsRoom(c, entry.room!) && (!c.guest || !entry.guest || c.guest === entry.guest));
    if (match) return { id: entry.id, nights: stay.nights, departure: addDays(entry.morning, stay.nights - 1) };
  }
  return undefined;
}

// Every calendar date the words can mean. More than one, or none, is for the reader to settle.
function possibleDates({ quote, kind }: Thread["relativeDates"][number], entry: Entry, translation: string) {
  if (!entry.morning) return [];
  const [date, time] = entry.localTime?.split(" ") ?? [];
  // A night log has no clock times, so its words may come from either side of midnight.
  const written = date ? [date] : [addDays(entry.morning, -1), entry.morning];
  let dates: string[] = [];
  if (kind === "next_day") {
    // After midnight, staff may mean the coming morning or the calendar day after it.
    dates = [...(time && time <= "07:00" ? [date] : []), ...written.map((day) => addDays(day, 1))];
  } else if (kind === "coming_weekday") {
    const weekdaysIn = (text: string) => WEEKDAYS.filter((day) => text.toLowerCase().includes(day));
    const words = weekdaysIn(quote).length > 0 ? quote : translation;
    const named = weekdaysIn(words);
    if (named.length !== 1) return [];
    dates = written.flatMap((day) => {
      const ahead = (WEEKDAYS.indexOf(named[0]) - new Date(day).getUTCDay() + 7) % 7;
      // "Friday" written on a Friday, and "next Friday" on any day, can also be a week later.
      return ahead === 0 || /\bnext\b/i.test(words) ? [addDays(day, ahead), addDays(day, ahead + 7)] : [addDays(day, ahead)];
    });
  }
  return [...new Set(dates)].sort();
}

export function departureFindings(
  thread: Thread,
  cited: Entry[],
  entries: Entry[],
  { stays, translations }: Pick<Interpretation, "stays" | "translations">,
): Finding {
  const finding: Finding = { refs: [], sentences: [], warnings: [] };
  const aboutDeparture = thread.relativeDates.some((date) => date.about === "departure");
  // These cannot be judged without knowing how long the guest was due to stay.
  const dependsOnStay = ["money_at_risk_before_departure", "occupancy_mismatch"].includes(thread.urgencyReason);
  const stay = aboutDeparture || dependsOnStay ? bookedStay(cited, entries, stays) : undefined;
  if (stay) {
    finding.refs.push(stay.id);
    finding.sentences.push(`The booked stay of ${stay.nights} nights ends on ${formatDate(stay.departure)}.`);
  }

  for (const relative of thread.relativeDates) {
    const { id, quote, kind, about } = relative;
    if (kind === "clear" || quote.search(DATE) >= 0) continue;
    const entry = cited.find((candidate) => candidate.id === id);
    if (!entry) continue;
    // Read days later, "tomorrow" would point at the wrong day without the time it was written.
    const dates = possibleDates(relative, entry, translations.find((translation) => translation.id === id)?.text ?? "");
    const written = entry.localTime ? formatTime(parse(entry.localTime)) : entry.morning && `the night ending ${formatDate(entry.morning)}`;
    const meaning = dates.length === 1 ? `, and means ${formatDate(dates[0])}` : "";
    if (written) finding.sentences.push(`"${quote}" was written on ${written}${meaning}.`);

    const compared = about === "departure" ? stay : undefined;
    const byBooking = compared ? ` ${compared.id} books ${compared.nights} nights, which ends on ${formatDate(compared.departure)}.` : "";
    const warned = finding.warnings.length;
    if (dates.length === 0) {
      finding.warnings.push(`"${quote}" in ${id} has no clear date.${byBooking}`);
    } else if (dates.length > 1) {
      finding.warnings.push(`"${quote}" in ${id} could mean ${dates.map(formatDate).join(" or ")}.${byBooking}`);
    } else if (compared && dates[0] !== compared.departure) {
      finding.warnings.push(`"${quote}" in ${id} means ${formatDate(dates[0])}, but${byBooking}`);
    }
    if (finding.warnings.length > warned && finding.unclearDate !== "checkout date") {
      finding.unclearDate = about === "departure" ? "checkout date" : "date";
    }
  }
  return finding;
}
