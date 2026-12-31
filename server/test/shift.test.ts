import { describe, expect, it } from "vitest";
import { splitShift } from "../src/shift.js";

const at = (...timestamps: string[]) => timestamps.map((timestamp) => ({ timestamp }));
const times = (entries: { timestamp: string }[]) => entries.map((entry) => entry.timestamp);

describe("splitShift", () => {
  it("cuts off at 07:00 on the requested morning, including 07:00 itself", () => {
    const shift = splitShift(
      at("2026-05-30T07:00:00+08:00", "2026-05-30T07:00:01+08:00"),
      "2026-05-30",
      "+08:00",
    );

    expect(times(shift.tonight)).toEqual(["2026-05-30T07:00:00+08:00"]);
    expect(times(shift.excluded)).toEqual(["2026-05-30T07:00:01+08:00"]);
  });

  it("treats the 24 hours before the cutoff as tonight", () => {
    const shift = splitShift(
      at("2026-05-29T07:00:00+08:00", "2026-05-29T07:00:01+08:00", "2026-05-29T23:40:00+08:00"),
      "2026-05-30",
      "+08:00",
    );

    expect(times(shift.earlier)).toEqual(["2026-05-29T07:00:00+08:00"]);
    expect(times(shift.tonight)).toEqual([
      "2026-05-29T07:00:01+08:00",
      "2026-05-29T23:40:00+08:00",
    ]);
  });

  it("applies the hotel's timezone to timestamps written in another offset", () => {
    // 23:30 UTC on the 29th is 07:30 on the 30th at +08:00, so it is after the cutoff.
    const shift = splitShift(
      at("2026-05-29T23:30:00Z", "2026-05-29T22:30:00Z"),
      "2026-05-30",
      "+08:00",
    );

    expect(times(shift.tonight)).toEqual(["2026-05-29T22:30:00Z"]);
    expect(times(shift.excluded)).toEqual(["2026-05-29T23:30:00Z"]);
  });

  it("handles a negative offset", () => {
    const shift = splitShift(at("2026-05-30T11:00:00Z", "2026-05-30T12:00:01Z"), "2026-05-30", "-05:00");

    expect(times(shift.tonight)).toEqual(["2026-05-30T11:00:00Z"]);
    expect(times(shift.excluded)).toEqual(["2026-05-30T12:00:01Z"]);
  });

  it("sorts by time, not by input order", () => {
    const shift = splitShift(
      at("2026-05-30T05:15:00+08:00", "2026-05-30T03:50:00+08:00", "2026-05-30T00:45:00+08:00"),
      "2026-05-30",
      "+08:00",
    );

    expect(times(shift.tonight)).toEqual([
      "2026-05-30T00:45:00+08:00",
      "2026-05-30T03:50:00+08:00",
      "2026-05-30T05:15:00+08:00",
    ]);
  });
});
