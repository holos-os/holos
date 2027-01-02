import { expect, test } from "vitest";

import { hexToHsv, hsvToHex } from "@/lib/hsv";

test("every colour survives the way there and back", () => {
  const channels = [0, 1, 2, 17, 64, 100, 127, 128, 129, 200, 233, 254, 255];
  const hexes = channels.flatMap((r) =>
    channels.flatMap((g) =>
      channels.map((b) => `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`),
    ),
  );
  expect(hexes.map((hex) => hsvToHex(hexToHsv(hex)))).toEqual(hexes);
});

test("a grey keeps the hue of the colour before it, and black the saturation as well", () => {
  const teal = hexToHsv("#0f766e");
  expect(hexToHsv("#808080", teal)).toEqual({ h: teal.h, s: 0, v: 128 / 255 });
  expect(hexToHsv("#000000", teal)).toEqual({ h: teal.h, s: teal.s, v: 0 });
});

test("both ends of the hues are red", () => {
  expect(hsvToHex({ h: 0, s: 1, v: 1 })).toBe("#ff0000");
  expect(hsvToHex({ h: 360, s: 1, v: 1 })).toBe("#ff0000");
});
