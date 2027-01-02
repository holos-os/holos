import { describe, expect, test } from "vitest";

import { matchesOption } from "@/lib/options";
import { countryOptions } from "@/lib/regions";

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
