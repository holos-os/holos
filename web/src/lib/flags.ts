// Only the URLs are part of the JavaScript. The browser loads a flag when it is
// about to be seen.
const files = import.meta.glob<string>(
  "../../node_modules/country-flag-icons/3x2/[A-Z][A-Z].svg",
  { eager: true, query: "?url", import: "default" },
);

const flags = new Map(
  Object.entries(files).map(([path, url]) => [path.slice(-"GB.svg".length, -".svg".length), url]),
);

/** The URL of a country's flag, which is 3:2. */
export function flagOf(country: string): string | undefined {
  return flags.get(country);
}
