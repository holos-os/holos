import { describe, expect, test, vi } from "vitest";

import { DateFormat, TimeFormat } from "@/gen/holos/preferences/v1/preferences_pb";
import { dateAt, daysBetween, formatDate, formatTime } from "@/lib/datetime";

test.each([
  [DateFormat.DMY_SLASH, "05/09/2027"],
  [DateFormat.MDY_SLASH, "09/05/2027"],
  [DateFormat.YMD_DASH, "2027-09-05"],
  [DateFormat.DMY_DOT, "05.09.2027"],
  [DateFormat.DMY_TEXT, "5 Sep 2027"],
])("date format %i", (dateFormat, expected) => {
  expect(formatDate("2027-09-05", { dateFormat })).toBe(expected);
});

describe("calendar dates do not shift, wherever the browser is", () => {
  test.each(["Pacific/Kiritimati", "UTC", "Pacific/Pago_Pago"])("%s", async (zone) => {
    const before = process.env.TZ;
    process.env.TZ = zone;
    try {
      // The module keeps its formatters, and they keep their time zone.
      vi.resetModules();
      const fresh = await import("@/lib/datetime");
      expect(fresh.formatDate("2027-01-01", { dateFormat: DateFormat.DMY_TEXT })).toBe(
        "1 Jan 2027",
      );
      expect(fresh.weekday("2027-01-01")).toBe("Friday");
      expect(fresh.daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    } finally {
      process.env.TZ = before;
    }
  });
});

test("days are counted across a change of the clocks", () => {
  expect(daysBetween("2027-03-27", "2027-03-29")).toBe(2);
  expect(daysBetween("2027-10-30", "2027-11-01")).toBe(2);
});

describe("times", () => {
  const moment = new Date("2027-07-01T23:05:00Z");

  test.each([
    ["Europe/London", TimeFormat.TIME_FORMAT_24_HOUR, "00:05"],
    ["Europe/London", TimeFormat.TIME_FORMAT_12_HOUR, "12:05 am"],
    ["Asia/Kolkata", TimeFormat.TIME_FORMAT_24_HOUR, "04:35"],
    ["America/New_York", TimeFormat.TIME_FORMAT_12_HOUR, "7:05 pm"],
  ])("in %s", (timeZone, timeFormat, expected) => {
    expect(formatTime(moment, { timeZone, timeFormat })).toBe(expected);
  });

  test("the date depends on the time zone", () => {
    expect(dateAt(moment, "UTC")).toBe("2027-07-01");
    expect(dateAt(moment, "Europe/London")).toBe("2027-07-02");
  });
});
