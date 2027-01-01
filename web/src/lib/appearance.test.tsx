import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { expect, test } from "vitest";

import { Theme } from "@/gen/holos/preferences/v1/preferences_pb";
import { AppearanceProvider } from "@/lib/appearance";

const themeScript = readFileSync("public/theme.js", "utf8");

test.each([
  [Theme.DARK, "dark"],
  [Theme.LIGHT, "light"],
  [undefined, ""],
])("the next visit starts with theme %s", (theme, expected) => {
  render(<AppearanceProvider theme={theme}>{null}</AppearanceProvider>);
  document.documentElement.className = "";
  runInThisContext(themeScript);
  expect(document.documentElement.className).toBe(expected);
});
