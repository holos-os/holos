import {
  DateFormat,
  type Preferences,
  TimeFormat,
} from "@/gen/holos/preferences/v1/preferences_pb";

/**
 * A calendar date such as "2027-12-31", without a time or a time zone. Keep
 * all-day dates in this form. A Date is a moment, so converting one to the other
 * needs a time zone and can move it to the next or previous day.
 */
export type IsoDate = string;

type DatePreferences = Pick<Preferences, "dateFormat">;
type TimePreferences = Pick<Preferences, "timeFormat" | "timeZone">;

/** "31/12/2027", in the format that the user prefers. */
export function formatDate(date: IsoDate, { dateFormat }: DatePreferences): string {
  const [year, month, day] = date.split("-");
  switch (dateFormat) {
    case DateFormat.DMY_SLASH:
      return `${day}/${month}/${year}`;
    case DateFormat.MDY_SLASH:
      return `${month}/${day}/${year}`;
    case DateFormat.DMY_DOT:
      return `${day}.${month}.${year}`;
    case DateFormat.DMY_TEXT:
      return `${Number(day)} ${monthName(date)} ${year}`;
    default:
      return date;
  }
}

/** "Friday", or "Fri". */
export function weekday(date: IsoDate, style: "long" | "short" = "long"): string {
  return intl("en-GB", { weekday: style, timeZone: "UTC" }).format(utcMidnight(date));
}

/** "14:05" or "2:05 pm", on the clock in the user's time zone. */
export function formatTime(moment: Date, { timeFormat, timeZone }: TimePreferences): string {
  const clock: Intl.DateTimeFormatOptions =
    timeFormat === TimeFormat.TIME_FORMAT_12_HOUR
      ? { hour: "numeric", minute: "2-digit", hourCycle: "h12" }
      : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
  return intl("en-GB", { ...clock, timeZone }).format(moment);
}

/** The calendar date at a moment, in the given time zone. */
export function dateAt(moment: Date, timeZone: string): IsoDate {
  // Swedish writes dates in the ISO order.
  return intl("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).format(
    moment,
  );
}

/** How many days later end is than start. */
export function daysBetween(start: IsoDate, end: IsoDate): number {
  return Math.round((utcMidnight(end).getTime() - utcMidnight(start).getTime()) / 86_400_000);
}

function monthName(date: IsoDate): string {
  // British English abbreviates September to four letters.
  return intl("en-US", { month: "short", timeZone: "UTC" }).format(utcMidnight(date));
}

function utcMidnight(date: IsoDate): Date {
  return new Date(`${date}T00:00:00Z`);
}

// Creating a formatter is slow enough to notice in a long list.
const formatters = new Map<string, Intl.DateTimeFormat>();

function intl(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = locale + JSON.stringify(options);
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    formatters.set(key, formatter);
  }
  return formatter;
}
