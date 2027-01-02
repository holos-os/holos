import { readFileSync } from "node:fs";

import { converter, wcagContrast } from "culori";
import { describe, expect, test } from "vitest";

import { deriveAccent, deriveTint, normalizeHex, type ThemeName } from "@/lib/accent";

// Without the line breaks that formatting adds inside light-dark().
const css = readFileSync("src/styles.css", "utf8")
  .replace(/\s+/g, " ")
  .replaceAll("( ", "(")
  .replaceAll(" )", ")");
const toRgb = converter("rgb");

/** Reads a neutral token from styles.css as it looks with the given accent. */
function token(name: string, theme: ThemeName, accent: string): string {
  const number = String.raw`([\d.]+)`;
  const color = String.raw`oklch\(${number} (?:0 0|calc\(${number} \* var\(--tint\)\) var\(--tint-hue\))\)`;
  const match = new RegExp(String.raw`--${name}: light-dark\(${color}, ${color}\);`).exec(css);
  if (!match) throw new Error(`styles.css has no neutral token --${name}`);
  const [l, c] = theme === "light" ? [match[1], match[2]] : [match[3], match[4]];
  const { hue, strength } = deriveTint(accent);
  const rgb = toRgb({ mode: "oklch", l: Number(l), c: Number(c ?? 0) * strength, h: hue });
  return `rgb(${channel(rgb.r)}, ${channel(rgb.g)}, ${channel(rgb.b)})`;
}

function channel(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 255);
}

const accents = {
  "default purple": "#7c3aed",
  yellow: "#ffff00",
  amber: "#facc15",
  black: "#000000",
  white: "#ffffff",
  "mid-grey": "#808080",
  "the grey between black and white text": "#767676",
  blue: "#0000ff",
  lime: "#00ff00",
  red: "#ff0000",
  "near-black green": "#001a00",
};

const surfaces = ["canvas", "background", "popover", "muted", "accent"];

describe.each(["light", "dark"] as const)("in the %s theme", (theme) => {
  test.each(Object.entries(accents))("%s holds WCAG AA", (_, hex) => {
    const accent = deriveAccent(hex, theme);

    expect(wcagContrast(accent.primaryForeground, accent.primary)).toBeGreaterThanOrEqual(4.5);
    expect(wcagContrast(accent.primaryForeground, accent.primaryHover)).toBeGreaterThanOrEqual(4.5);
    expect(accent.primaryHover).not.toBe(accent.primary);
    expect(wcagContrast(accent.primaryText, accent.primarySoft)).toBeGreaterThanOrEqual(4.5);
    expect(wcagContrast(token("foreground", theme, hex), accent.primarySoft)).toBeGreaterThan(4.5);

    const tooWeak = (color: string, ratio: number, names = surfaces) =>
      names.filter((name) => wcagContrast(color, token(name, theme, hex)) < ratio);
    expect(tooWeak(accent.primary, 3)).toEqual([]);
    expect(tooWeak(accent.primaryText, 4.5)).toEqual([]);
    expect(tooWeak(token("foreground", theme, hex), 7)).toEqual([]);
    expect(tooWeak(token("muted-foreground", theme, hex), 4.5)).toEqual([]);
    expect(tooWeak(token("input", theme, hex), 3, ["canvas", "background", "popover"])).toEqual([]);
    expect(tooWeak(token("thumb-border", theme, hex), 3, ["accent"])).toEqual([]);
    expect(tooWeak(token("foreground", theme, hex), 7, ["thumb"])).toEqual([]);
  });
});

test("an accent that is legible already is used exactly as chosen", () => {
  expect(deriveAccent("#7c3aed", "light").primary).toBe("#7c3aed");
  expect(deriveAccent("#facc15", "dark").primary).toBe("#facc15");
});

test("the fallback in styles.css is the default accent", () => {
  const light = deriveAccent("#7c3aed", "light");
  const dark = deriveAccent("#7c3aed", "dark");
  for (const [name, key] of [
    ["primary", "primary"],
    ["primary-hover", "primaryHover"],
    ["primary-foreground", "primaryForeground"],
    ["primary-text", "primaryText"],
    ["primary-soft", "primarySoft"],
  ] as const) {
    expect(css).toContain(`--${name}: light-dark(${light[key]}, ${dark[key]});`);
  }
  expect(css).toContain(`--tint-hue: ${deriveTint("#7c3aed").hue};`);
});

test("a grey accent leaves the neutrals grey", () => {
  for (const grey of ["#000000", "#808080", "#ffffff"]) {
    expect(deriveTint(grey).strength).toBe(0);
  }
});

test.each([
  ["#7C3AED", "#7c3aed"],
  ["7c3aed", "#7c3aed"],
  [" #abc ", "#aabbcc"],
  ["#12345", undefined],
  ["purple", undefined],
  ["", undefined],
])("normalizeHex(%j)", (input, expected) => {
  expect(normalizeHex(input)).toBe(expected);
});
