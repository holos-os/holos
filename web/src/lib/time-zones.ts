import rawTimeZones from "@vvo/tzdb/raw-time-zones.json";

import type { Option } from "@/lib/options";
import { countryOptions } from "@/lib/regions";

/** The zones of one country whose clocks agree from now on. */
interface Group {
  /** IANA names, former ones included. The first is the one to save. */
  zones: string[];
  city: string;
  country?: Option;
  keywords: string;
}

const utc: Group = {
  zones: ["UTC", "Etc/UTC", "Etc/UCT", "Etc/Universal", "Etc/Zulu", "UCT", "Universal", "Zulu"],
  city: "UTC",
  keywords: "Coordinated Universal Time",
};

// What Chromium calls America/Atikokan. IANA links it to Panama.
const coralHarbour = "America/Coral_Harbour";

/** The only country that uses a time zone. Nothing if there is none. */
export function countryOf(timeZone: string): string | undefined {
  return rawTimeZones.find(({ name, group }) => zonesOf(name, group).includes(timeZone))
    ?.countryCode;
}

/**
 * The time zones to choose from, by their offset at the given moment and then by
 * name. Zones that differed only in the past share an option. That of the current
 * zone has exactly this zone as its value, so that it stays as it is until
 * somebody chooses another.
 */
export function timeZoneOptions(now: Date, current: string): Option[] {
  const groups = [utc, ...countryGroups()];
  if (!groups.some(({ zones }) => zones.includes(current))) {
    groups.push({ zones: [current], city: current, keywords: "" });
  }
  return groups
    .flatMap(({ zones, city, country, keywords }) => {
      const known = zones.find(isKnown);
      if (!known) return [];
      const minutes = offsetAt(now, known);
      const option: Option = {
        value: zones.includes(current) ? current : known,
        lead: formatOffset(minutes),
        label: city,
        detail: country?.label === city ? undefined : country?.label,
        keywords: [keywords, country?.keywords, ...zones].join(" "),
      };
      return [{ minutes, option }];
    })
    .toSorted(
      (a, b) => a.minutes - b.minutes || a.option.label.localeCompare(b.option.label, "en-GB"),
    )
    .map(({ option }) => option);
}

function countryGroups(): Group[] {
  const countries = new Map(countryOptions().map((option) => [option.value, option]));
  return rawTimeZones.map(({ name, group, countryCode, mainCities, alternativeName }) => {
    const country = countries.get(countryCode);
    const spellings = [...mainCities, country?.label ?? "", alternativeName.replace(/ Time$/, "")];
    const city = name.slice(name.lastIndexOf("/") + 1).replaceAll("_", " ");
    return {
      zones: zonesOf(name, group),
      // The names of zones have no accents and hardly any punctuation.
      city: spellings.find((spelling) => lettersOf(spelling) === lettersOf(city)) ?? city,
      country,
      keywords: [alternativeName, ...mainCities].join(" "),
    };
  });
}

function zonesOf(name: string, group: string[]): string[] {
  const zones = new Set([name, ...group]);
  zones.delete(coralHarbour);
  if (name === "America/Atikokan") zones.add(coralHarbour);
  return [...zones];
}

function lettersOf(text: string): string {
  return text
    .normalize("NFD")
    .replaceAll(/[^\p{L}]/gu, "")
    .toLowerCase();
}

/** Older browsers lack the newest zones and names. */
function isKnown(timeZone: string): boolean {
  try {
    return Boolean(new Intl.DateTimeFormat("en-GB", { timeZone }));
  } catch {
    return false;
  }
}

/** In minutes, positive east of Greenwich. */
function offsetAt(now: Date, timeZone: string): number {
  const name = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(now)
    .find(({ type }) => type === "timeZoneName")?.value;
  // "GMT-09:30", or only "GMT".
  const [, sign, hours, minutes] = /([+-])(\d\d):(\d\d)/.exec(name ?? "") ?? [];
  return (sign === "-" ? -1 : 1) * (Number(hours ?? 0) * 60 + Number(minutes ?? 0));
}

function formatOffset(minutes: number): string {
  const size = Math.abs(minutes);
  const parts = [Math.floor(size / 60), size % 60].map((part) => String(part).padStart(2, "0"));
  // A minus sign is as wide as a plus sign.
  return `UTC${minutes < 0 ? "−" : "+"}${parts.join(":")}`;
}
