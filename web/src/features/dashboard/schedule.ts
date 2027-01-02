import { type Timestamp, timestampDate } from "@bufbuild/protobuf/wkt";

import type { AllDay, Event } from "@/gen/holos/dashboard/v1/dashboard_pb";
import type { Preferences } from "@/gen/holos/preferences/v1/preferences_pb";
import { dateAt, daysBetween, formatDate, formatTime, type IsoDate, weekday } from "@/lib/datetime";

export interface AgendaEntry {
  event: Event;
  /** When it takes place, as far as today is concerned. */
  from: string;
  /** Missing if from says it all, as in "All day". */
  until?: string;
  /** "Day 2 of 3", for events that last several days. */
  day?: string;
  /** Missing for all-day events, which are neither over nor still to come. */
  start?: Date;
  end?: Date;
}

/** Describes events the way a list of today's events shows them. */
export function toAgenda(events: Event[], today: IsoDate, preferences: Preferences): AgendaEntry[] {
  return events.map((event) => {
    const { schedule } = event;
    if (schedule.case !== "timed") {
      return { event, from: "All day", day: schedule.value && dayOf(schedule.value, today) };
    }
    const start = date(schedule.value.start);
    const end = date(schedule.value.end ?? schedule.value.start);
    return { event, ...timeRange(start, end, today, preferences), start, end };
  });
}

/** Where the line for the current time goes: before this entry. */
export function nowIndex(entries: AgendaEntry[], now: Date): number {
  const next = entries.findIndex(({ start }) => start && start > now);
  return next === -1 ? entries.length : next;
}

export function isOver({ end }: AgendaEntry, now: Date): boolean {
  return end !== undefined && end <= now;
}

function timeRange(start: Date, end: Date, today: IsoDate, preferences: Preferences) {
  const from = formatTime(start, preferences);
  const until = formatTime(end, preferences);
  if (start.getTime() === end.getTime()) return { from };

  // An event that ends at midnight does not touch the day that begins then.
  const endsToday = dateAt(new Date(end.getTime() - 1), preferences.timeZone) <= today;
  if (dateAt(start, preferences.timeZone) < today) {
    return { from: endsToday ? `Until ${until}` : "All day" };
  }
  if (endsToday) return { from, until };

  const endDate = dateAt(end, preferences.timeZone);
  // A week from now, the weekday would be today's again.
  const day =
    daysBetween(today, endDate) < 7 ? weekday(endDate, "short") : formatDate(endDate, preferences);
  return { from, until: `${day} ${until}` };
}

function dayOf({ startDate, endDate }: AllDay, today: IsoDate): string | undefined {
  const days = daysBetween(startDate, endDate) + 1;
  return days > 1 ? `Day ${daysBetween(startDate, today) + 1} of ${days}` : undefined;
}

function date(timestamp: Timestamp | undefined): Date {
  return timestamp ? timestampDate(timestamp) : new Date(0);
}
