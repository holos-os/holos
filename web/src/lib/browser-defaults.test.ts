import { describe, expect, test, vi } from "vitest";

import { DateFormat } from "@/gen/holos/preferences/v1/preferences_pb";
import { browserDefaults, guessDateFormat, uses12Hours } from "@/lib/browser-defaults";

describe("suggestions from the browser", () => {
  test.each([
    ["Europe/London", "Europe/London", "GB"],
    ["America/Chicago", "America/Chicago", "US"],
    ["Europe/Zurich", "Europe/Zurich", "CH"],
    // Names that lists leave out stay as they are.
    ["America/North_Dakota/Beulah", "America/North_Dakota/Beulah", "US"],
    ["Asia/Calcutta", "Asia/Calcutta", "IN"],
    ["America/Coral_Harbour", "America/Coral_Harbour", "CA"],
    ["Etc/GMT+5", "Etc/GMT+5", ""],
    ["UTC", "UTC", ""],
    ["Etc/Unknown", "UTC", ""],
    ["+00:00", "UTC", ""],
  ])("the time zone %s", (timeZone, expectedZone, expectedCountry) => {
    const options = Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      ...options,
      timeZone,
    });
    const { country, timeZone: suggestedZone } = browserDefaults("en-US");
    expect(suggestedZone).toBe(expectedZone);
    expect(country).toBe(expectedCountry);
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
