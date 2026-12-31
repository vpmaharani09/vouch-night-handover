const DAY_MS = 24 * 60 * 60 * 1000;

const HEADING = /^\s{0,3}(#{1,6})\s+(.*)$/;
const DIVIDER = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>/;
const BULLET = /^(\s*)([-*+]|\d{1,3}[.)])\s+/;

const WEEKDAY = "(?:\\b(?<weekday>mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\\b,?\\s+)?";
export const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b";
export const DATE = new RegExp(
  WEEKDAY +
    "(?:\\b(?<isoY>\\d{4})-(?<isoM>\\d{2})-(?<isoD>\\d{2})\\b" +
    "|\\b(?<d3>\\d{1,2})[/.-](?<m3>\\d{1,2})[/.-](?<y3>\\d{4})\\b" +
    `|\\b(?<d1>\\d{1,2})(?:st|nd|rd|th)?\\s+(?<m1>${MONTH})(?:,?\\s+(?<y1>\\d{4}))?` +
    `|\\b(?<m2>${MONTH})\\s+(?<d2>\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(?<y2>\\d{4}))?)`,
  "gi",
);
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export interface HeadingDate {
  month: number;
  day: number;
  year?: number;
  weekday?: number;
}

export function readDate({ groups }: RegExpMatchArray): HeadingDate {
  const g = groups!;
  const monthName = (g.m1 ?? g.m2)?.slice(0, 3).toLowerCase();
  const year = g.isoY ?? g.y1 ?? g.y2 ?? g.y3;
  return {
    month: monthName ? MONTHS.indexOf(monthName) + 1 : Number(g.isoM ?? g.m3),
    day: Number(g.isoD ?? g.d1 ?? g.d2 ?? g.d3),
    year: year ? Number(year) : undefined,
    weekday: g.weekday ? WEEKDAYS.indexOf(g.weekday.slice(0, 3).toLowerCase()) : undefined,
  };
}

function toTime({ month, day, weekday }: HeadingDate, year: number) {
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  const exists = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return exists && (weekday === undefined || date.getUTCDay() === weekday) ? time : undefined;
}

// Without a year, only a weekday can fix one. Otherwise the date counts as unclear.
function resolveDate(date: HeadingDate, morning: number) {
  if (date.year !== undefined) return toTime(date, date.year);
  if (date.weekday === undefined) return undefined;
  const year = new Date(morning).getUTCFullYear();
  return [year - 1, year, year + 1]
    .map((candidate) => toTime(date, candidate))
    .filter((time) => time !== undefined)
    .sort((a, b) => Math.abs(a - morning) - Math.abs(b - morning))[0];
}

// "27-28 May 2026" names both dates, so the shared month is written out for each.
const RANGE = "(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:[-–—/&,→]|to|and)\\s*(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\s+)?(\\d{1,2})(?:st|nd|rd|th)?";
const DAYS_THEN_MONTH = new RegExp(`(?<![\\d:/.-])${RANGE}\\s*(\\s${MONTH}|/\\d{1,2}/\\d{4})`, "gi");
const MONTH_THEN_DAYS = new RegExp(`\\b(${MONTH})\\s+${RANGE}(?!\\d)`, "gi");
const expandRanges = (heading: string) =>
  heading.replace(DAYS_THEN_MONTH, "$1$3 to $2$3").replace(MONTH_THEN_DAYS, "$1 $2 to $1 $3");

// A night is named by the date of the morning that ends it.
function headingNight(heading: string, matches: RegExpMatchArray[], morning: number) {
  const dates = matches.map(readDate);
  const times = dates.map((date) => resolveDate(date, morning));
  let end: number | undefined;

  if (dates.length === 1 && times[0] !== undefined) {
    const lead = heading.slice(0, matches[0].index);
    // Another day number means the heading may name a different night. Clock times do not count.
    if (/\d/.test(lead.replace(/\d{1,2}[:.]\d{2}/g, ""))) return null;
    if (/\bmorning\b/i.test(lead)) end = times[0];
    else if (/\b(night|shift|overnight)\b/i.test(lead)) end = times[0] + DAY_MS;
  } else if (dates.length === 2) {
    // One clear date settles its neighbour, as in "31 Dec 2025 to 1 Jan".
    const neighbour = (other: number | undefined, date: HeadingDate, step: number) =>
      other === undefined || date.year !== undefined
        ? undefined
        : toTime(date, new Date(other + step).getUTCFullYear());
    const first = times[0] ?? neighbour(times[1], dates[0], -DAY_MS);
    const second = times[1] ?? neighbour(times[0], dates[1], DAY_MS);
    if (first !== undefined && second !== undefined && second - first === DAY_MS) end = second;
  }

  return end === undefined ? null : new Date(end).toISOString().slice(0, 10);
}

export interface Excerpt {
  id: string;
  text: string;
  morning: string | null;
}

export function splitProse(proseText: string, morningDate: string): Excerpt[] {
  const morning = Date.parse(`${morningDate}T00:00:00Z`);
  const excerpts: Excerpt[] = [];
  let night: string | null = null;
  let nightLevel = 0;
  let block: { start: number; end: number; quote: boolean; bulletIndent?: number } | undefined;

  const flush = () => {
    if (!block) return;
    const id = `prose_${String(excerpts.length + 1).padStart(3, "0")}`;
    excerpts.push({ id, text: proseText.slice(block.start, block.end), morning: night });
    block = undefined;
  };

  // Offsets rather than split lines keep every excerpt an exact slice of the input.
  for (const match of proseText.matchAll(/[^\n]*\n?/g)) {
    const line = match[0].replace(/\r?\n$/, "");
    const start = match.index;
    const end = start + line.length;
    const heading = HEADING.exec(line);
    const bullet = BULLET.exec(line);
    const quote = QUOTE.test(line);

    if (line.trim() === "" || DIVIDER.test(line)) {
      flush();
    } else if (heading) {
      flush();
      const marks = heading[1];
      const title = expandRanges(heading[2]);
      const dates = [...title.matchAll(DATE)];
      if (dates.length > 0) {
        night = headingNight(title, dates, morning);
        nightLevel = marks.length;
      } else if (marks.length <= nightLevel) {
        night = null;
      }
    } else if (bullet && !(block?.bulletIndent !== undefined && bullet[1].length > block.bulletIndent)) {
      flush();
      block = { start, end, quote: false, bulletIndent: bullet[1].length };
    } else {
      if (block && block.quote !== quote) flush();
      if (block) block.end = end;
      else block = { start, end, quote };
    }
  }
  flush();
  return excerpts;
}
