import { flagOf } from "@/lib/flags";
import type { Option } from "@/lib/options";

// ISO 3166-1 alpha-2. Browsers can name countries but cannot list them.
const countryCodes =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ " +
  "BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM " +
  "DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS " +
  "GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN " +
  "KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ " +
  "MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM " +
  "PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV " +
  "SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI " +
  "VN VU WF WS YE YT ZA ZM ZW";

// What people type when it is not the name that the list shows.
const otherNames: Record<string, string> = {
  AE: "UAE",
  CD: "DRC Democratic Republic",
  CZ: "Czech Republic",
  GB: "UK Great Britain England Scotland Wales",
  KR: "South Korea",
  KP: "North Korea",
  MM: "Burma",
  NL: "Holland",
  TR: "Turkey",
  US: "USA America",
  VA: "Holy See",
};

// Browsers still list some zones under a former spelling.
const renamedZones: Record<string, string> = {
  "America/Godthab": "America/Nuuk",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Europe/Kiev": "Europe/Kyiv",
  // What Chromium says when it cannot tell.
  "Etc/Unknown": "UTC",
};

export function countryOptions(): Option[] {
  const names = new Intl.DisplayNames("en-GB", { type: "region" });
  return countryCodes
    .split(" ")
    .map((code) => ({
      value: code,
      label: names.of(code) ?? code,
      image: flagOf(code),
      keywords: `${code} ${otherNames[code] ?? ""}`,
    }))
    .toSorted((a, b) => a.label.localeCompare(b.label, "en-GB"));
}

/** The only country that uses a time zone. Nothing if several do, or none. */
export function countryOf(timeZone: string): string | undefined {
  const countries = countryCodes
    .split(" ")
    .filter((code) => timeZonesOf(code).map(currentZoneName).includes(timeZone));
  return countries.length === 1 ? countries[0] : undefined;
}

/** Empty for codes that are no country, and in browsers that do not know. */
export function timeZonesOf(country: string): string[] {
  if (!countryCodes.split(" ").includes(country)) return [];
  // Newer than the types, and a property in older browsers.
  const locale = new Intl.Locale("und", { region: country }) as Intl.Locale & {
    getTimeZones?: () => string[];
    timeZones?: string[];
  };
  return locale.getTimeZones?.() ?? locale.timeZones ?? [];
}

/**
 * Every time zone, with its offset at the given moment. Browsers leave some out,
 * such as Etc/GMT+5, so the current one is added if it is missing.
 */
export function timeZoneOptions(now: Date, current: string): Option[] {
  const zones = new Set(["UTC", ...Intl.supportedValuesOf("timeZone")]);
  if (![...zones].map(currentZoneName).includes(current)) zones.add(current);
  return [...zones]
    .map((zone) => {
      const value = currentZoneName(zone);
      return {
        value,
        label: value.replaceAll("_", " "),
        detail: offset(value, now),
        keywords: zone,
      };
    })
    .toSorted((a, b) => a.label.localeCompare(b.label, "en-GB"));
}

export function currentZoneName(zone: string): string {
  return renamedZones[zone] ?? zone;
}

function offset(timeZone: string, now: Date): string {
  const name = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(now)
    .find((part) => part.type === "timeZoneName")?.value;
  // "GMT+01:00", or only "GMT".
  return (name ?? "").replace("GMT", "UTC");
}
