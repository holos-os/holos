import { DateFormat, Theme, TimeFormat } from "@/gen/holos/preferences/v1/preferences_pb";
import { countryOf, currentZoneName, timeZonesOf } from "@/lib/regions";

/** The theme that the operating system uses. */
export function browserTheme(): Theme {
  return matchMedia("(prefers-color-scheme: dark)").matches ? Theme.DARK : Theme.LIGHT;
}

/** What the browser suggests for the preferences of somebody who has none yet. */
export function browserDefaults(language: string = navigator.language) {
  const timeZone = currentZoneName(Intl.DateTimeFormat().resolvedOptions().timeZone);
  return {
    country: guessCountry(language, timeZone),
    timeZone,
    dateFormat: guessDateFormat(language),
    timeFormat: uses12Hours(language)
      ? TimeFormat.TIME_FORMAT_12_HOUR
      : TimeFormat.TIME_FORMAT_24_HOUR,
  };
}

/**
 * The language often says en-US far away from the United States, so the time
 * zone has the last word. Empty if it does not settle the matter.
 */
export function guessCountry(language: string, timeZone: string): string {
  const region = new Intl.Locale(language).region ?? "";
  if (timeZonesOf(region).map(currentZoneName).includes(timeZone)) return region;
  return countryOf(timeZone) ?? "";
}

export function guessDateFormat(language: string): DateFormat {
  const parts = new Intl.DateTimeFormat(language, { dateStyle: "short" }).formatToParts(
    new Date(2027, 11, 31),
  );
  const first = parts.find(({ type }) => type === "day" || type === "month" || type === "year");
  if (first?.type === "year") return DateFormat.YMD_DASH;
  if (first?.type === "month") return DateFormat.MDY_SLASH;
  return parts.some(({ value }) => value.startsWith("."))
    ? DateFormat.DMY_DOT
    : DateFormat.DMY_SLASH;
}

export function uses12Hours(language: string): boolean {
  return new Intl.DateTimeFormat(language, { hour: "numeric" }).resolvedOptions().hour12 ?? false;
}
