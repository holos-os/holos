import { create } from "@bufbuild/protobuf";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { describe, expect, test } from "vitest";

import { isOver, nowIndex, toAgenda } from "@/features/dashboard/schedule";
import { EventKind, EventSchema } from "@/gen/holos/dashboard/v1/dashboard_pb";
import {
  DateFormat,
  PreferencesSchema,
  TimeFormat,
} from "@/gen/holos/preferences/v1/preferences_pb";

const today = "2027-07-02";
const preferences = create(PreferencesSchema, {
  timeZone: "Europe/London", // An hour ahead of UTC on this day.
  dateFormat: DateFormat.DMY_TEXT,
  timeFormat: TimeFormat.TIME_FORMAT_24_HOUR,
});

const at = (time: string) => timestampFromDate(new Date(time));

function timed(start: string, end: string) {
  return create(EventSchema, {
    id: start,
    kind: EventKind.EVENT,
    schedule: { case: "timed", value: { start: at(start), end: at(end) } },
  });
}

function allDay(startDate: string, endDate: string) {
  return create(EventSchema, { schedule: { case: "allDay", value: { startDate, endDate } } });
}

describe("when an event takes place", () => {
  test.each([
    ["within today", "2027-07-02T08:00:00Z", "2027-07-02T08:30:00Z", "09:00", "09:30"],
    ["a moment", "2027-07-02T08:00:00Z", "2027-07-02T08:00:00Z", "09:00", undefined],
    ["until midnight", "2027-07-02T20:00:00Z", "2027-07-02T23:00:00Z", "21:00", "00:00"],
    ["into tomorrow", "2027-07-02T22:00:00Z", "2027-07-03T01:00:00Z", "23:00", "Sat 02:00"],
    ["over two midnights", "2027-07-02T22:00:00Z", "2027-07-03T23:00:00Z", "23:00", "Sun 00:00"],
    ["for six days", "2027-07-02T22:00:00Z", "2027-07-08T08:00:00Z", "23:00", "Thu 09:00"],
    ["for a week", "2027-07-02T22:00:00Z", "2027-07-09T08:00:00Z", "23:00", "9 Jul 2027 09:00"],
    ["since yesterday", "2027-07-01T20:00:00Z", "2027-07-02T06:30:00Z", "Until 07:30", undefined],
    ["around today", "2027-07-01T20:00:00Z", "2027-07-03T06:30:00Z", "All day", undefined],
  ])("%s", (_, start, end, from, until) => {
    const [entry] = toAgenda([timed(start, end)], today, preferences);
    expect([entry?.from, entry?.until]).toEqual([from, until]);
  });

  test("all-day events count their days", () => {
    const entries = toAgenda(
      [allDay(today, today), allDay("2027-07-01", "2027-07-04")],
      today,
      preferences,
    );
    expect(entries.map(({ from, day }) => [from, day])).toEqual([
      ["All day", undefined],
      ["All day", "Day 2 of 4"],
    ]);
  });
});

test("the line for now goes before the next event, and never above all-day ones", () => {
  const entries = toAgenda(
    [
      allDay(today, today),
      timed("2027-07-02T08:00:00Z", "2027-07-02T12:00:00Z"),
      timed("2027-07-02T14:00:00Z", "2027-07-02T15:00:00Z"),
    ],
    today,
    preferences,
  );
  const now = new Date("2027-07-02T10:00:00Z");
  expect(nowIndex(entries, now)).toBe(2);
  expect(entries.map((entry) => isOver(entry, now))).toEqual([false, false, false]);

  expect(nowIndex(entries, new Date("2027-07-02T05:00:00Z"))).toBe(1);
  const evening = new Date("2027-07-02T20:00:00Z");
  expect(nowIndex(entries, evening)).toBe(3);
  expect(entries.map((entry) => isOver(entry, evening))).toEqual([false, true, true]);
});
