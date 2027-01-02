/** One entry of a searchable list. */
export interface Option {
  value: string;
  label: string;
  /** The URL of a small picture shown before the label, such as a flag. */
  image?: string;
  /** Shown beside the label. */
  detail?: string;
  /** Found by searching, but not shown. */
  keywords?: string;
}

/**
 * Whether every word of the query begins a word of the option, whatever its
 * case, accents and punctuation. "lon" finds London but not Blanc-Sablon.
 */
export function matchesOption({ label, detail, keywords }: Option, query: string): boolean {
  const words = toWords(`${label} ${detail ?? ""} ${keywords ?? ""}`);
  return toWords(query).every((start) => words.some((word) => word.startsWith(start)));
}

function toWords(text: string): string[] {
  return text
    .normalize("NFD")
    .replaceAll(/[\p{Diacritic}'’]/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}+:]+/u)
    .filter(Boolean);
}
