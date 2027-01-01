import { Code, ConnectError } from "@connectrpc/connect";
import { expect, test } from "vitest";

import { errorMessage, isUnreachable } from "@/lib/errors";

const unreachable = "Holos could not be reached. Check your connection and try again.";

test.each([
  ["a failed fetch", new ConnectError("Failed to fetch", Code.Unknown), unreachable],
  ["a proxy's error page", new ConnectError("HTTP 502", Code.Unavailable), unreachable],
  ["the server's own words", new ConnectError("Try later.", Code.Unavailable), "Try later."],
  ["a mistake in the app", new TypeError("x is not a function"), "Something went wrong."],
  ["another mistake", new RangeError("Invalid time value"), "Something went wrong."],
])("%s", (_, error, message) => {
  expect(errorMessage(error)).toBe(message);
  expect(isUnreachable(error)).toBe(message === unreachable);
});
