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
  // The server has the real value. This copy avoids a flash while it loads.
  if (name) localStorage.setItem(storageKey, name);
  else localStorage.removeItem(storageKey);
}

/** Applies the theme of the last visit, until the server says what it is. */
export function applyRememberedTheme(): void {
  const name = localStorage.getItem(storageKey);
  if (name === "light" || name === "dark") document.documentElement.classList.add(name);
}

const properties = [
  ["primary", "--primary"],
  ["primaryHover", "--primary-hover"],
  ["primaryForeground", "--primary-foreground"],
  ["primaryText", "--primary-text"],
  ["primarySoft", "--primary-soft"],
] as const satisfies [keyof Accent, string][];

function applyAccent(hex: string): void {
  const { style } = document.documentElement;
  const light = deriveAccent(hex, "light");
  const dark = deriveAccent(hex, "dark");
  for (const [key, property] of properties) {
    style.setProperty(property, `light-dark(${light[key]}, ${dark[key]})`);
  }
  const tint = deriveTint(hex);
  style.setProperty("--tint-hue", String(tint.hue));
  style.setProperty("--tint", String(tint.strength));
}

interface Appearance {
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
  useLayoutEffect(() => {
    if (shownAccent) applyAccent(shownAccent);
  }, [shownAccent]);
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
