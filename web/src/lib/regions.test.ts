import { describe, expect, test } from "vitest";

import { DateFormat } from "@/gen/holos/preferences/v1/preferences_pb";
import { guessCountry, guessDateFormat, uses12Hours } from "@/lib/browser-defaults";
import { matchesOption } from "@/lib/options";
import { countryOptions, timeZoneOptions } from "@/lib/regions";

describe("searching countries", () => {
  const countries = countryOptions();
  const search = (query: string) =>
    countries.filter((option) => matchesOption(option, query)).map(({ value }) => value);

  test("every country has a name", () => {
    expect(countries).toHaveLength(249);
    expect(countries.filter(({ label, value }) => label === value)).toEqual([]);
  });

  test("every country has a flag", () => {
    const withoutFlag = countries.filter(({ image, value }) => !image?.endsWith(`/${value}.svg`));
    expect(withoutFlag).toEqual([]);
  });

  test.each([
    ["uk", "GB"],
    ["  united KING", "GB"],
    ["cote divoire", "CI"],
    ["Côte d'Ivoire", "CI"],
    ["holland", "NL"],
    ["de", "DE"],
  ])("%j finds %s", (query, expected) => {
    expect(search(query)).toContain(expected);
  });
});

test("time zones are found by the start of the city", () => {
  const zones = timeZoneOptions(new Date("2027-07-01T00:00:00Z"), "Europe/London");
  const search = (query: string) =>
    zones.filter((option) => matchesOption(option, query)).map(({ value }) => value);
  expect(search("new york")).toEqual(["America/New_York"]);
  expect(search("lon")).toContain("Europe/London");
  expect(search("lon")).not.toContain("America/Blanc-Sablon");
  expect(zones.find(({ value }) => value === "Europe/London")?.detail).toBe("UTC+01:00");
  expect(zones.filter(({ value }) => value === "UTC")).toHaveLength(1);
  expect(zones.map(({ value }) => value)).not.toContain("Asia/Calcutta");
});

test.each(["Etc/GMT+5", "Asia/Kolkata", "UTC"])("%s is listed once if it is in use", (zone) => {
  const zones = timeZoneOptions(new Date("2027-07-01T00:00:00Z"), zone);
  expect(zones.filter(({ value }) => value === zone)).toHaveLength(1);
});

describe("suggestions from the browser", () => {
  test.each([
    ["en-GB", "Europe/London", "GB"],
    ["en-US", "America/Chicago", "US"],
    ["en-US", "Europe/London", "GB"],
    ["en", "Europe/Paris", "FR"],
    ["de-CH", "Europe/Zurich", "CH"],
    ["en-US", "UTC", ""],
  ])("%s in %s is %j", (language, timeZone, expected) => {
    expect(guessCountry(language, timeZone)).toBe(expected);
  });

  test.each([
    ["en-GB", DateFormat.DMY_SLASH, false],
    ["en-US", DateFormat.MDY_SLASH, true],
    ["de-DE", DateFormat.DMY_DOT, false],
    ["sv-SE", DateFormat.YMD_DASH, false],
  ])("formats for %s", (language, dateFormat, twelveHours) => {
    expect(guessDateFormat(language)).toBe(dateFormat);
    expect(uses12Hours(language)).toBe(twelveHours);
  });
});
