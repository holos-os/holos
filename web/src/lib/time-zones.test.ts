import { describe, expect, test } from "vitest";

import { matchesOption } from "@/lib/options";
import { countryOf, timeZoneOptions } from "@/lib/time-zones";

const summer = new Date("2027-07-01T00:00:00Z");
const zones = timeZoneOptions(summer, "Europe/London");
const search = (query: string) =>
  zones.filter((option) => matchesOption(option, query)).map(({ value }) => value);
const row = (value: string) => zones.find((option) => option.value === value);

describe("the list", () => {
  test("zones that differ only in the past share a row", () => {
    const values = zones.map(({ value }) => value);
    expect(new Set(values).size).toBe(values.length);
    expect(values.filter((value) => /North_Dakota|Indiana|Kentucky/.test(value))).toEqual([]);
    expect(search("united states").toSorted()).toEqual([
      "America/Adak",
      "America/Anchorage",
      "America/Chicago",
      "America/Denver",
      "America/Los_Angeles",
      "America/New_York",
      "America/Phoenix",
      "Pacific/Honolulu",
    ]);
  });

  test("rows say the offset, the city and the country", () => {
    expect(row("America/Sao_Paulo")).toMatchObject({
      lead: "UTC−03:00",
      label: "São Paulo",
      detail: "Brazil",
    });
    expect(row("UTC")).toMatchObject({ lead: "UTC+00:00", label: "UTC" });
    // Not "Singapore Singapore".
    expect(row("Asia/Singapore")?.detail).toBeUndefined();
  });

  test("the offset is that of the given moment", () => {
    const winter = timeZoneOptions(new Date("2027-01-01T00:00:00Z"), "Europe/London");
    const leads = (options: typeof zones, label: string) =>
      options.find((option) => option.label === label)?.lead;
    expect([leads(winter, "London"), leads(zones, "London")]).toEqual(["UTC+00:00", "UTC+01:00"]);
    expect([leads(winter, "Denver"), leads(zones, "Denver")]).toEqual(["UTC−07:00", "UTC−06:00"]);
    expect([leads(winter, "Phoenix"), leads(zones, "Phoenix")]).toEqual(["UTC−07:00", "UTC−07:00"]);
  });

  test("the smallest offset comes first, and names decide between equal ones", () => {
    const expected = [
      "Pago Pago", // −11:00
      "Honolulu", // −10:00
      "Marquesas", // −09:30
      "St. John's", // −02:30
      "Reykjavík", // +00:00, like the next
      "UTC",
      "London", // +01:00
      "Kabul", // +04:30
      "Almaty", // +05:00, like the next
      "Karachi",
      "Colombo", // +05:30, like the next
      "Kolkata",
      "Kathmandu", // +05:45
      "Kiritimati", // +14:00
    ];
    const labels = zones.map(({ label }) => label);
    expect(labels.filter((label) => expected.includes(label))).toEqual(expected);
  });

  test("every zone that Intl offers belongs to a row", () => {
    const withOwnRow = Intl.supportedValuesOf("timeZone").filter((zone) => !countryOf(zone));
    expect(withOwnRow).toEqual([]);
  });

  // Node.js brings its own rules, and package.json pins its version.
  test("rows of one country have different rules from now on", () => {
    const start = Date.UTC(2027, 0, 1);
    const fortnights = Array.from({ length: 52 }, (_, i) => new Date(start + i * 14 * 86_400_000));
    const rows = new Map<string, string[]>();
    for (const { value } of zones) {
      const format = new Intl.DateTimeFormat("en-GB", { timeZone: value, timeStyle: "short" });
      const rules = [countryOf(value), ...fortnights.map((date) => format.format(date))].join();
      rows.set(rules, [...(rows.get(rules) ?? []), value]);
    }
    // These agree since 2026, when more of Canada stopped changing its clocks.
    expect([...rows.values()].filter(({ length }) => length > 1)).toEqual([
      ["America/Vancouver", "America/Whitehorse"],
      ["America/Edmonton", "America/Regina"],
      ["America/Atikokan", "America/Winnipeg"],
    ]);
  });
});

describe("searching", () => {
  test.each([
    ["beulah", ["America/Chicago"]],
    ["north dakota", ["America/Chicago"]],
    ["new salem", ["America/Chicago"]],
    ["indianapolis", ["America/New_York"]],
    ["new york", ["America/New_York"]],
    ["calcutta", ["Asia/Kolkata"]],
    ["mumbai", ["Asia/Kolkata"]],
    ["kiev", ["Europe/Kyiv"]],
    ["coral harbour", ["America/Atikokan"]],
    ["sao paulo", ["America/Sao_Paulo"]],
    ["scotland", ["Europe/London"]],
    ["utc+05:45", ["Asia/Kathmandu"]],
  ])("%j finds only %j", (query, expected) => {
    expect(search(query)).toEqual(expected);
  });

  test("the name of the time finds every city that uses it", () => {
    expect(search("central time")).toEqual(
      expect.arrayContaining(["America/Chicago", "America/Mexico_City", "America/Winnipeg"]),
    );
  });

  test("words match from their start", () => {
    expect(search("lon")).toContain("Europe/London");
    expect(search("lon")).not.toContain("America/Blanc-Sablon");
  });
});

describe("the current zone", () => {
  test.each([
    ["America/North_Dakota/Beulah", "Chicago", "America/Chicago"],
    ["America/Indiana/Indianapolis", "New York", "America/New_York"],
    ["Asia/Calcutta", "Kolkata", "Asia/Kolkata"],
    ["Etc/UTC", "UTC", "UTC"],
  ])("%s keeps its name in the row of %s", (current, label, usual) => {
    const options = timeZoneOptions(summer, current);
    expect(options).toHaveLength(zones.length);
    expect(options.find((option) => option.value === current)?.label).toBe(label);
    expect(options.find((option) => option.value === usual)).toBeUndefined();
  });

  test("one that belongs to no country has a row of its own", () => {
    const options = timeZoneOptions(summer, "Etc/GMT+5");
    expect(options).toHaveLength(zones.length + 1);
    expect(options.find(({ value }) => value === "Etc/GMT+5")).toMatchObject({
      lead: "UTC−05:00",
      label: "Etc/GMT+5",
    });
  });
});
