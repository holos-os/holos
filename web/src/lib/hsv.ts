import { convertHsvToRgb, convertRgbToHsv, formatHex, modeRgb, useMode as registerMode } from "culori/fn";

const toRgb = registerMode(modeRgb);

/** A colour as the colour picker lays it out. */
export interface Hsv {
  /** In degrees, from 0 to 360. Both ends are red. */
  h: number;
  /** From 0 to 1, as is v. */
  s: number;
  v: number;
}

/**
 * Greys have no hue, and black has no saturation either. Those are taken from
 * the previous colour, so that passing through a grey does not reset them.
 */
export function hexToHsv(hex: string, previous: Hsv = { h: 0, s: 0, v: 0 }): Hsv {
  const { h, s, v } = convertRgbToHsv(toRgb(hex) ?? { r: 0, g: 0, b: 0 });
  return { h: h ?? previous.h, s: v === 0 ? previous.s : s, v };
}

/** Undoes hexToHsv exactly. */
export function hsvToHex(hsv: Hsv): string {
  return formatHex(convertHsvToRgb(hsv));
}
