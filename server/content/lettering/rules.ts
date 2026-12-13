/**
 * Whether the words a model painted are the words we asked for (ai-images/social-posts D2; Q54).
 * Pure: the read-back is a model's answer, this is the deterministic judge of it.
 */

/** Two pictures with painted words, then one without, onto which we place the words ourselves (D2). */
export const LETTERED_PICTURES = 3;
export const LETTERING_READS = 2;

/** Commas grouping thousands the Indian or the Western way; any other comma between digits is a misprint. */
const GROUPED = /^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})$/;

/**
 * Case, spacing around ₹ and %, valid thousands separators and the ways a rupee is written are not
 * differences (D2); a space between words is, so "Noor" is never found inside "Noorjahan".
 */
export function normaliseLettering(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\b(?:rs\.?|inr)\s*(?=\d)/g, "₹")
    .replace(/\d+(?:,\d+)+/g, (run) => (GROUPED.test(run) ? run.replace(/,/g, "") : run))
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *([₹%]) */g, "$1")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

const escapeRegExp = (char: string) => char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isWordChar = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);

/**
 * `needle` stands on its own in `haystack`: never the "₹999" inside "₹9999", nor "Noor" inside
 * "Noorjahan". Words painted over two lines still read as one.
 */
function standsAlone(haystack: string, needle: string): boolean {
  if (!needle) return false;
  const chars = [...needle];
  const body = chars.map((char) => (char === " " ? "[ \\n]" : escapeRegExp(char))).join("\\n?");
  const before = isWordChar(chars[0]) ? "(?<![\\p{L}\\p{N}])" : "";
  const after = isWordChar(chars[chars.length - 1]) ? "(?![\\p{L}\\p{N}])" : "";
  return new RegExp(`${before}${body}${after}`, "u").test(haystack);
}

const digitRuns = (text: string) => text.match(/\d+/g) ?? [];

export interface LetteringVerdict {
  ok: boolean;
  /** Words we asked for that were not read back. */
  missing: string[];
  /** Numbers read back that none of our words hold: a misprinted or invented price. */
  stray: string[];
}

/**
 * Every intended word is read back, and no number appears that is not one of ours (Q54): a picture
 * showing the right price beside a wrong one has still misprinted a price.
 */
export function checkLettering(intended: readonly string[], readBack: string): LetteringVerdict {
  const seen = normaliseLettering(readBack);
  const wanted = intended.map(normaliseLettering);
  const missing = intended.filter((_, index) => !standsAlone(seen, wanted[index] as string));
  const ours = new Set(wanted.flatMap(digitRuns));
  const stray = digitRuns(seen).filter((run) => !ours.has(run));
  return { ok: missing.length === 0 && stray.length === 0, missing, stray };
}

/** The whole-percent saving an offer gives, rounded down so the words never promise more (Q55). */
export function percentOff(pricePaise: number, offerPricePaise: number): number {
  if (pricePaise <= 0 || offerPricePaise >= pricePaise) return 0;
  return Math.floor(((pricePaise - offerPricePaise) * 100) / pricePaise);
}
