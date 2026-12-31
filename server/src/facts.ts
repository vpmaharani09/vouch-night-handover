import type { Entry } from "./entries.js";
import { DATE, MONTH, readDate } from "./prose.js";

const DAY_MS = 24 * 60 * 60 * 1000;
export const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const NUMBER_WORDS = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
// Capitalised words that are ordinary English in a handover rather than names.
const COMMON_CAPITALS = new Set(["room", "rooms", "mr", "mrs", "ms", "english", "next", "id"]);

const pad = (value: number | string) => String(value).padStart(2, "0");
const compact = (text: string) => text.toLowerCase().replaceAll(/[-'’\s]/g, "");

function extract(text: string) {
  const facts = {
    dates: new Set<string>(),
    years: new Set<string>(),
    weekdays: new Set<string>(),
    times: new Set<string>(),
    amounts: new Set<string>(),
    rooms: new Set<string>(),
    numbers: new Set<string>(),
  };
  for (const [day] of text.toLowerCase().matchAll(/\b(sun|mon|tues|wednes|thurs|fri|satur)day\b/g)) facts.weekdays.add(day);

  // Each kind is removed once read, so "30 May" is never also counted as the number 30.
  let rest = text.replace(DATE, (...args) => {
    const { month, day, year } = readDate({ groups: args.at(-1) } as RegExpMatchArray);
    facts.dates.add(`${pad(month)}-${pad(day)}`);
    if (year) facts.years.add(String(year));
    return " ";
  });
  rest = rest.replace(/(\d{1,2})月(\d{1,2})[日号]/g, (_match, month, day) => {
    facts.dates.add(`${pad(month)}-${pad(day)}`);
    return " ";
  });
  rest = rest.replace(/(?<![\d.])(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?m\b\.?/gi, (_match, hour, minute, half) => {
    const hours = (Number(hour) % 12) + (half.toLowerCase() === "p" ? 12 : 0);
    facts.times.add(`${pad(hours)}:${minute ?? "00"}`);
    return " ";
  });
  rest = rest.replace(/(?<!\d)(\d{1,2}):(\d{2})(?!\d)/g, (_match, hour, minute) => {
    facts.times.add(`${pad(hour)}:${minute}`);
    return " ";
  });
  rest = rest.replace(/(?:\b([A-Z]{3})\s?|([$€£¥₹]))(\d[\d,]*(?:\.\d+)?)/g, (_match, code, symbol, value) => {
    facts.amounts.add(`${code ?? symbol} ${Number(value.replaceAll(",", ""))}`);
    return " ";
  });
  for (const [, list] of rest.matchAll(/\brooms?\s+(\d+(?:(?:\s*,\s*|\s+and\s+|\s*,\s*and\s+|\s*&\s*)\d+)*)/gi)) {
    for (const [room] of list.matchAll(/\d+/g)) facts.rooms.add(room);
  }
  for (const [value] of rest.matchAll(/(?<![\w.])\d+(?:,\d{3})*(?:\.\d+)?/g)) {
    facts.numbers.add(String(Number(value.replaceAll(",", ""))));
  }
  for (const [word] of rest.toLowerCase().matchAll(/\b[a-z]+\b/g)) {
    const index = NUMBER_WORDS.indexOf(word);
    if (index >= 0) facts.numbers.add(String(index + 2));
  }
  return facts;
}

// Hours written without minutes or am/pm. A bare number is a count, not a time.
const WHOLE_HOUR = /(?<!\d)(\d{1,2})\s*(?:点|點|时|時|o['’]?clock)|\b(?:jam|pukul)\s+(\d{1,2})(?!\d)/giu;

// Latin words are compared whole, so "Chen" is not found in "kitchen". Scripts without spaces have no such words.
const wordsIn = (text: string) =>
  new Set((text.match(/[\p{Script=Latin}\p{N}]+(?:['’-][\p{Script=Latin}\p{N}]+)*/gu) ?? []).flatMap((word) => {
    const base = word.replace(/['’]s$/i, "");
    return [base, ...base.split("-")].map(compact);
  }));

interface Evidence {
  cited: Entry[];
  translations: string[];
  // Every entry in the request, so a guest from an uncited entry can be recognised.
  everyone: Entry[];
  hotelName: string;
}

// Returns the rooms, names, amounts, dates and times in the text that no cited entry supports.
export function ungroundedFacts(text: string, { cited, translations, everyone, hotelName }: Evidence): string[] {
  const said = extract(text);
  const source = extract(cited.map((entry) => entry.text).join("\n"));
  const translated = extract(translations.join("\n"));

  for (const entry of cited) {
    if (entry.room) source.numbers.add(String(Number(entry.room) || entry.room));
    if (entry.localTime) {
      source.dates.add(entry.localTime.slice(5, 10));
      source.times.add(entry.localTime.slice(11));
      source.years.add(entry.localTime.slice(0, 4));
    }
    // An entry logged at 02:00 still belongs to the night that began the evening before.
    if (entry.morning) {
      const evening = new Date(Date.parse(entry.morning) - DAY_MS).toISOString();
      source.dates.add(evening.slice(5, 10)).add(entry.morning.slice(5));
      source.years.add(evening.slice(0, 4)).add(entry.morning.slice(0, 4));
    }
  }
  for (const year of source.years) {
    for (const date of source.dates) source.weekdays.add(WEEKDAYS[new Date(`${year}-${date}T00:00:00Z`).getUTCDay()]);
  }

  const hours = new Set(
    cited.flatMap((entry) => [...entry.text.matchAll(WHOLE_HOUR)].map(([, before, after]) => Number(before ?? after) % 12)),
  );
  const amountValues = new Set([...source.amounts].map((amount) => amount.split(" ")[1]));
  const missing: string[] = [];
  const report = (values: Set<string>, supported: (value: string) => boolean) => {
    for (const value of values) if (!supported(value)) missing.push(value);
  };
  report(said.dates, (date) =>
    source.dates.has(date) || (translated.dates.has(date) && source.numbers.has(String(Number(date.slice(3))))),
  );
  report(said.years, (year) => source.years.has(year));
  report(said.weekdays, (day) => source.weekdays.has(day) || translated.weekdays.has(day));
  report(said.times, (time) => {
    const hour = Number(time.slice(0, 2));
    const wholeHour = time.endsWith(":00") && hours.has(hour % 12);
    const inTranslation = translated.times.has(time) && [hour, hour % 12 || 12].some((value) => source.numbers.has(String(value)));
    return source.times.has(time) || wholeHour || inTranslation;
  });
  report(said.amounts, (amount) => source.amounts.has(amount));
  report(said.rooms, (room) => source.numbers.has(room));
  // Small counts may be written as words in the original language, so the translation can support them.
  report(said.numbers, (number) =>
    source.numbers.has(number) ||
    (amountValues.has(number) && !said.rooms.has(number)) ||
    (Number(number) <= 12 && translated.numbers.has(number)),
  );

  const known = [
    hotelName,
    ...translations,
    ...cited.flatMap((entry) => [entry.text, entry.guest ?? "", entry.type ?? "", entry.status ?? ""]),
  ].join(" ").replaceAll("_", " ");
  const knownWords = wordsIn(known);
  const isKnown = (name: string) => (/\p{Script=Latin}/u.test(name) ? knownWords.has(compact(name)) : known.includes(name));
  const month = new RegExp(`^${MONTH}$`, "i");
  const names = new Set<string>();
  for (const { guest } of everyone) {
    for (const [name] of (guest ?? "").matchAll(/\p{L}{3,}/gu)) {
      if (new RegExp(`(?<!\\p{L})${name}(?!\\p{L})`, "u").test(text)) names.add(name);
    }
  }
  for (const match of text.matchAll(/(?<=[^.!?:;"“”(\s]\s+)\p{Lu}[\p{L}'’-]*/gu)) {
    const word = match[0].replace(/['’]s$/, "");
    if (WEEKDAYS.includes(word.toLowerCase()) || month.test(word) || COMMON_CAPITALS.has(word.toLowerCase())) continue;
    if (/^[A-Z]{3}$/.test(word) && [...said.amounts].some((amount) => amount.startsWith(word))) continue;
    names.add(word);
  }
  for (const name of names) if (!isKnown(name)) missing.push(name);

  return [...new Set(missing)];
}

const APPROVED = /\b(?:approved|authori[sz]ed)\b/gi;
const UNDECIDED = /\b(?:no|not|never|nor|without|until|unless|if|whether|before|once|be|mark|ask\w*|request\w*|instruct\w*|tell\w*|want\w*|claim\w*|propos\w*)\b/i;

// True when the text states an approval as a fact, not as something missing, asked for or still to decide.
export function assertsApproval(text: string) {
  return [...text.matchAll(APPROVED)].some((match) => {
    const clause = text.slice(0, match.index).split(/[.!?;\n]/).at(-1)!;
    return !UNDECIDED.test(clause);
  });
}
