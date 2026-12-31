import { splitProse } from "./prose.js";
import type { HandoverRequest } from "./request.js";
import { splitShift } from "./shift.js";

export interface Entry {
  id: string;
  kind: "event" | "prose";
  // The morning that ends the entry's shift, or null when no night can be determined.
  morning: string | null;
  text: string;
  loggedAt?: string;
  // Hotel-local "YYYY-MM-DD HH:MM", so later steps need no timezone handling.
  localTime?: string;
  type?: string;
  room?: string | null;
  guest?: string | null;
  status?: string;
}

export const isCheckIn = ({ type }: Entry) => /^check[_ -]?in(?![a-z])/i.test(type ?? "");

const HOUR_MS = 60 * 60 * 1000;

function hotelTime(timestamp: string, timezone: string) {
  const offset = Date.parse("1970-01-01T00:00:00Z") - Date.parse(`1970-01-01T00:00:00${timezone}`);
  const local = Date.parse(timestamp) + offset;
  // A shift includes 07:00 itself, hence the extra millisecond.
  const shifted = local - 7 * HOUR_MS - 1 + 24 * HOUR_MS;
  return {
    localTime: new Date(local).toISOString().slice(0, 16).replace("T", " "),
    morning: new Date(shifted).toISOString().slice(0, 10),
  };
}

export function prepareEntries({ hotel, events, proseText, morningDate }: HandoverRequest) {
  const shift = splitShift(events, morningDate, hotel.timezone);
  const eventEntries: Entry[] = [...shift.earlier, ...shift.tonight].map((event) => ({
    id: event.id,
    kind: "event",
    ...hotelTime(event.timestamp, hotel.timezone),
    text: event.description,
    loggedAt: event.timestamp,
    type: event.type,
    room: event.room,
    guest: event.guest,
    status: event.status,
  }));

  const eventIds = new Set(events.map((event) => event.id));
  const excerpts = splitProse(proseText, morningDate);
  const proseEntries: Entry[] = excerpts
    .filter((excerpt) => excerpt.morning === null || excerpt.morning <= morningDate)
    .map((excerpt) => {
      let { id } = excerpt;
      while (eventIds.has(id)) id = `${id}_p`;
      return { ...excerpt, id, kind: "prose" };
    });

  const night = (entry: Entry) => entry.morning ?? morningDate;
  return {
    entries: [...eventEntries, ...proseEntries].sort((a, b) => night(a).localeCompare(night(b))),
    excludedByCutoff: shift.excluded.length + excerpts.length - proseEntries.length,
  };
}
