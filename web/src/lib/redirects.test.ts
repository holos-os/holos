import { expect, test } from "vitest";

import { safeReturnPath, signInUrl } from "@/lib/redirects";

test.each(["/", "/calendar?view=week#today", "/people/1"])("%j is kept", (path) => {
  expect(safeReturnPath(path)).toBe(path);
});

test.each([
  "//evil.example",
  "//[",
  String.raw`/\evil.example`,
  "/\t/evil.example",
  "/\n/evil.example",
  "/.//evil.example",
  "https://evil.example",
  "javascript:alert(1)",
  "people",
  "",
  undefined,
  ["/people"],
])("%j is refused", (path) => {
  expect(safeReturnPath(path)).toBeUndefined();
});

test("the path survives the trip to the server", () => {
  const url = new URL(signInUrl("/calendar?a=1&b=2"), "http://localhost");
  expect(url.pathname).toBe("/auth/login");
  expect(url.searchParams.get("return_to")).toBe("/calendar?a=1&b=2");
  expect(signInUrl()).toBe("/auth/login");
});
