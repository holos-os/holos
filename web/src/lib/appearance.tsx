import { createContext, type ReactNode, useContext, useLayoutEffect, useState } from "react";

import { Theme } from "@/gen/holos/preferences/v1/preferences_pb";
import { type Accent, deriveAccent, deriveTint } from "@/lib/accent";

const storageKey = "holos-theme";

/** Applies a theme, or follows the operating system without one. */
function applyTheme(theme: Theme | undefined): void {
  const name = theme === Theme.LIGHT ? "light" : theme === Theme.DARK ? "dark" : undefined;
  const { classList } = document.documentElement;
  classList.toggle("light", name === "light");
  classList.toggle("dark", name === "dark");
  // The server has the real value. public/theme.js applies this copy while it loads.
  if (name) localStorage.setItem(storageKey, name);
  else localStorage.removeItem(storageKey);
}

const properties = [
  ["primary", "--primary"],
  ["primaryHover", "--primary-hover"],
  ["primaryForeground", "--primary-foreground"],
  ["primaryText", "--primary-text"],
  ["primarySoft", "--primary-soft"],
] as const satisfies [keyof Accent, string][];

/** Applies an accent, or returns to the default in styles.css without one. */
function applyAccent(hex: string | undefined): void {
  const { style } = document.documentElement;
  if (!hex) {
    for (const property of [...properties.map(([, name]) => name), "--tint-hue", "--tint"]) {
      style.removeProperty(property);
    }
    return;
  }
  const light = deriveAccent(hex, "light");
  const dark = deriveAccent(hex, "dark");
  for (const [key, property] of properties) {
    style.setProperty(property, `light-dark(${light[key]}, ${dark[key]})`);
  }
  const tint = deriveTint(hex);
  style.setProperty("--tint-hue", String(tint.hue));
  style.setProperty("--tint", String(tint.strength));
}

/** Lets the next visit begin without the theme of this one. */
export function forgetTheme(): void {
  localStorage.removeItem(storageKey);
}

interface Appearance {
  /** The default without one. */
  accent?: string;
  /** Follows the operating system without one. */
  theme?: Theme;
}

const PreviewContext = createContext<(preview: Appearance) => void>(() => {});

/**
 * Applies the saved accent and theme before the browser paints, unless a page
 * previews others. Nothing else may apply them.
 */
export function AppearanceProvider({
  accent,
  theme,
  children,
}: Appearance & { children: ReactNode }) {
  const [preview, setPreview] = useState<Appearance>({});
  const shownAccent = preview.accent ?? accent;
  const shownTheme = preview.theme ?? theme;
  useLayoutEffect(() => applyAccent(shownAccent), [shownAccent]);
  useLayoutEffect(() => applyTheme(shownTheme), [shownTheme]);
  return <PreviewContext value={setPreview}>{children}</PreviewContext>;
}

/** Shows an accent or a theme that is not saved, for as long as the component is there. */
export function useAppearancePreview({ accent, theme }: Appearance): void {
  const setPreview = useContext(PreviewContext);
  useLayoutEffect(() => {
    setPreview({ accent, theme });
    return () => setPreview({});
  }, [accent, theme, setPreview]);
}
