const DAY_MS = 24 * 60 * 60 * 1000;

export function splitShift<T extends { timestamp: string }>(
  events: T[],
  morningDate: string,
  timezone: string,
) {
  const cutoff = Date.parse(`${morningDate}T07:00:00${timezone}`);
  const sorted = [...events].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  const tonightStart = cutoff - DAY_MS;

  return {
    earlier: sorted.filter((e) => Date.parse(e.timestamp) <= tonightStart),
    tonight: sorted.filter((e) => {
      const time = Date.parse(e.timestamp);
      return time > tonightStart && time <= cutoff;
    }),
    excluded: sorted.filter((e) => Date.parse(e.timestamp) > cutoff),
  };
}
