import type { HandoverResponse } from "../../server/src/response.js";

export type Handover = HandoverResponse;

export interface Sample {
  hotel: { name: string; timezone: string };
  events: { timestamp: string }[];
  proseText: string;
}

export type View =
  | { status: "loading" | "failed"; sample?: Sample; date?: string }
  | { status: "ready"; sample: Sample; date: string; handover: Handover };

const HOUR_MS = 60 * 60 * 1000;

export const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 24 * HOUR_MS).toISOString().slice(0, 10);

export function hotelClock(timestamp: string, timezone: string) {
  const offset = Date.parse("1970-01-01T00:00:00Z") - Date.parse(`1970-01-01T00:00:00${timezone}`);
  return new Date(Date.parse(timestamp) + offset);
}

// A shift ends at 07:00 and includes it, so anything later belongs to the next morning.
export function latestMorning({ events, hotel }: Sample) {
  const last = Math.max(...events.map((event) => hotelClock(event.timestamp, hotel.timezone).getTime()));
  return new Date(last + 17 * HOUR_MS - 1).toISOString().slice(0, 10);
}

async function getJson(fetcher: typeof fetch, url: string, init?: RequestInit) {
  const response = await fetcher(url, init);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

// Calling the returned function without a date retries the current one.
export function createLoader(fetcher: typeof fetch, show: (view: View) => void) {
  let sample: Sample | undefined;
  let date: string | undefined;
  let latest = 0;

  return async function load(next?: string) {
    const mine = ++latest;
    date = next ?? date;
    show({ status: "loading", sample, date });
    try {
      sample ??= (await getJson(fetcher, "/sample")) as Sample;
      if (mine !== latest) return;
      const morningDate = (date ??= latestMorning(sample));
      show({ status: "loading", sample, date });
      const handover = (await getJson(fetcher, "/handover", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...sample, morningDate }),
      })) as Handover;
      if (!Array.isArray(handover.items)) throw new Error("/handover answered without items");
      // An answer for a date the user has left must not replace the one they are looking at.
      if (mine === latest) show({ status: "ready", sample, date: morningDate, handover });
    } catch (error) {
      console.error(error);
      if (mine === latest) show({ status: "failed", sample, date });
    }
  };
}
