import {
  clampChroma,
  formatHex,
  modeLrgb,
  modeOklch,
  modeRgb,
  useMode as registerMode,
  wcagContrast,
} from "culori/fn";

registerMode(modeRgb);
registerMode(modeLrgb);
const toOklch = registerMode(modeOklch);

/**
 * The surfaces an accent is drawn on. Their lightness must match styles.css,
 * which accent.test.ts checks.
 */
const themes = {
  // An accent that is too light for white is darkened, and the reverse.
  light: { surfaces: [0.995, 0.966, 0.94], soft: { l: 0.94, c: 0.035 }, ink: 0.23, step: -0.005 },
  dark: { surfaces: [0.16, 0.19, 0.28], soft: { l: 0.28, c: 0.06 }, ink: 0.93, step: 0.005 },
};

export type ThemeName = keyof typeof themes;

export interface Accent {
  /** Fills, such as the main button. Holds 3:1 on every surface. */
  primary: string;
  primaryHover: string;
  /** Text on top of either fill. Holds 4.5:1. */
  primaryForeground: string;
  /** The accent as text and icons. Holds 4.5:1 on every surface and on soft. */
  primaryText: string;
  /** A faint background that marks a selection. */
  primarySoft: string;
}

interface Lch {
  l: number;
  c: number;
  h: number;
}

// A little above AA, because the surfaces have a faint tint of their own.
const textContrast = 4.6;
const fillContrast = 3.1;

/** Turns any #RRGGBB into shades that are legible in the given theme. */
export function deriveAccent(hex: string, theme: ThemeName): Accent {
  const { surfaces, soft, ink, step } = themes[theme];
  const base = parse(hex);
  const backgrounds = surfaces.map((l) => toHex({ l, c: 0, h: 0 }));
  const primarySoft = toHex({ l: soft.l, c: Math.min(base.c, soft.c), h: base.h });

  // A mid-grey would look like secondary text, so a colourless accent stands
  // out by its strength instead.
  const textBase = base.c < 0.02 ? { ...base, l: ink } : base;

  const fill = shiftUntil(base, step, (shade) => holds(shade, backgrounds, fillContrast));
  const primary = toHex(fill);
  const primaryForeground = wcagContrast(primary, "#ffffff") >= 4.5 ? "#ffffff" : "#000000";

  return {
    primary,
    primaryHover: toHex({ ...fill, l: fill.l + hoverShift(fill.l, primaryForeground) }),
    primaryForeground,
    primaryText: toHex(
      shiftUntil(textBase, step, (shade) =>
        holds(shade, [...backgrounds, primarySoft], textContrast),
      ),
    ),
    primarySoft,
  };
}

/** The accent's hue, and how much of it the neutral colours may take on. */
export function deriveTint(hex: string): { hue: number; strength: number } {
  const { c, h } = parse(hex);
  return { hue: Math.round(h), strength: Math.round(Math.min(c / 0.1, 1) * 100) / 100 };
}

/**
 * A CSS value for any stored colour, such as an event's, that is visible in both
 * themes, or for another of its shades.
 */
export function visibleColor(hex: string, shade: keyof Accent = "primary"): string {
  return `light-dark(${deriveAccent(hex, "light")[shade]}, ${deriveAccent(hex, "dark")[shade]})`;
}

/** Accepts what people type or paste: with or without #, three digits or six. */
export function normalizeHex(input: string): string | undefined {
  const digits = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim())?.[1]?.toLowerCase();
  if (!digits) return undefined;
  return `#${digits.length === 3 ? digits.replaceAll(/./g, "$&$&") : digits}`;
}

// Moves away from the text colour where there is room, so contrast only grows.
function hoverShift(lightness: number, foreground: string): number {
  if (foreground === "#ffffff") return lightness > 0.3 ? -0.05 : 0.18;
  return lightness > 0.9 ? -0.08 : 0.05;
}

function holds(shade: Lch, backgrounds: string[], ratio: number): boolean {
  const hex = toHex(shade);
  return backgrounds.every((background) => wcagContrast(hex, background) >= ratio);
}

// Always ends, because black holds on light surfaces and white on dark ones.
function shiftUntil(base: Lch, step: number, accepts: (shade: Lch) => boolean): Lch {
  let shade = base;
  while (!accepts(shade)) {
    shade = { ...shade, l: Math.min(1, Math.max(0, shade.l + step)) };
  }
  return shade;
}

function parse(hex: string): Lch {
  const { l, c, h } = toOklch(hex) ?? { l: 0.5, c: 0, h: 0 };
  // The conversion leaves a trace of chroma in greys, with a meaningless hue.
  return c < 0.002 ? { l, c: 0, h: 0 } : { l, c, h: h ?? 0 };
}

function toHex(color: Lch): string {
  return formatHex(clampChroma({ mode: "oklch", ...color }, "oklch"));
}
