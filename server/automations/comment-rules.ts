import { AUTOMATIONS_COPY } from "./automations-copy";
import { COMMENT_DM_MAX, KEYWORD_PATTERN, type DmProduct } from "./automations.types";

/** Pure rules of comment-to-DM (comment-automations D3, Q3, Q4). */

/**
 * A comment's words (D3): NFKD, Latin accents stripped, case folded, split on anything not a letter, mark or digit.
 * Only Latin's combining accents go: a Devanagari vowel sign is part of the word ("दुकान" is not "दुकानें").
 */
export function tokensOf(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}

/** Whether the comment holds the keyword as a whole word (R3): "Shop 🙏" does, "shopping" does not. */
export function matchesKeyword(text: string, keyword: string): boolean {
  const [wanted] = tokensOf(keyword);
  return Boolean(wanted) && tokensOf(text).includes(wanted!);
}

export function isKeyword(keyword: string): boolean {
  return KEYWORD_PATTERN.test(keyword);
}

const productLines = (p: DmProduct) =>
  [p.name, p.buyUrl ? `${AUTOMATIONS_COPY.buyNow}: ${p.buyUrl}` : null, `${AUTOMATIONS_COPY.seeDetails}: ${p.pageUrl}`].filter(Boolean).join("\n");

/**
 * The DM: the shop's words, then each product's name and links (Q4). A product whose lines would
 * pass Instagram's 1,000 characters is left out rather than cut mid-link.
 */
export function composeCommentDm(opening: string, products: readonly DmProduct[]): string {
  let text = opening;
  for (const product of products) {
    const next = `${text}\n\n${productLines(product)}`;
    if (next.length > COMMENT_DM_MAX) break;
    text = next;
  }
  return text;
}
