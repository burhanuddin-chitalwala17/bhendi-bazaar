import { paiseToRupees } from "@server/shared/money";
import { AUTOMATIONS_COPY as COPY } from "./automations-copy";
import { tokensOf } from "./comment-rules";
import { BUTTON_TITLE_MAX, PRODUCT_STATE, WHICH_ONE_MAX, type ProductState } from "./auto-replies.types";

/** Pure rules of product answers (social-selling/product-answers D2, D3): what was asked, which products a link names, and the card's words. */

/**
 * Price, stock and size words in English, Hindi and Hinglish (D2), matched as whole words by the same normaliser as
 * every other reply. "available" is stock: COD's "is COD available" is matched first by the common questions.
 */
export const PRODUCT_INTENT_WORDS: readonly string[] = [
  "price", "prices", "rate", "cost", "kitna", "kitne", "kitni", "kya rate", "daam", "dam", "keemat", "kimat", "pp", "dm price",
  "available", "availability", "stock", "in stock", "hai kya", "milega", "mil jayega",
  "size", "sizes", "xs", "s", "m", "l", "xl", "xxl", "xxxl", "free size",
  "कीमत", "दाम", "कितना", "कितने", "रेट", "साइज़", "साइज", "स्टॉक", "मिलेगा",
];

/** Whether the words hold the phrase's tokens next to each other, in order. */
function holds(words: readonly string[], phrase: string): boolean {
  const wanted = tokensOf(phrase);
  if (wanted.length === 0) return false;
  for (let i = 0; i + wanted.length <= words.length; i++) if (wanted.every((t, j) => words[i + j] === t)) return true;
  return false;
}

/** Whether a message asks about a product's price, stock or size (D2). A size letter counts alone or beside "hai"/"size", so the "m" of "I'm" is not a size. */
export function asksAboutProduct(text: string | null): boolean {
  if (!text) return false;
  const words = tokensOf(text);
  if (words.length === 0) return false;
  const sizeLetter = (w: string) => ["xs", "s", "m", "l", "xl", "xxl", "xxxl"].includes(w);
  return PRODUCT_INTENT_WORDS.some((phrase) => {
    const tokens = tokensOf(phrase);
    if (tokens.length === 1 && sizeLetter(tokens[0])) {
      return words.includes(tokens[0]) && (words.length === 1 || words.includes("hai") || words.includes("size"));
    }
    return holds(words, phrase);
  });
}

/** The slugs of our own product pages a message links to (D1), in order, once each; another site's links are ignored. */
export function productSlugsIn(text: string | null, origin: string): string[] {
  if (!text) return [];
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return [];
  }
  const slugs: string[] = [];
  for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    let url: URL;
    try {
      url = new URL(match[0]);
    } catch {
      continue;
    }
    const slug = url.host === host ? /^\/product\/([^/?#]+)\/?$/.exec(url.pathname)?.[1] : undefined;
    if (slug && !slugs.includes(slug)) slugs.push(slug);
  }
  return slugs;
}

const rupees = (paise: number) => `₹${paiseToRupees(paise).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);

export interface ProductCardInput {
  name: string;
  state: ProductState;
  /** The list price, and the price the product page shows today (ADR-0018); equal when there is no offer. */
  listPaise: number;
  pricePaise: number;
  /** The family's sizes or options in stock and on sale, in the page's order; empty for a product with no family. */
  inStock: readonly string[];
  buyUrl: string | null;
  pageUrl: string;
  auctionUrl: string | null;
}

/** The answer (D3, ux copy deck): "<name> · ₹<price> (was ₹<list>) · In stock: <sizes>", then its links. */
export function productCard(input: ProductCardInput): string {
  if (input.state === PRODUCT_STATE.AUCTION) {
    return [COPY.productAuction, input.auctionUrl ? `${COPY.seeAuction}: ${input.auctionUrl}` : null].filter(Boolean).join("\n");
  }
  const price = input.pricePaise < input.listPaise ? fill(COPY.productPriceWas, { price: rupees(input.pricePaise), list: rupees(input.listPaise) }) : rupees(input.pricePaise);
  const stock =
    input.state === PRODUCT_STATE.OUT_OF_STOCK ? COPY.productOutOfStock : input.inStock.length > 0 ? fill(COPY.productInStockSizes, { sizes: input.inStock.join(", ") }) : COPY.productInStock;
  const lines = [[input.name, price, stock].join(" · ")];
  if (input.state === PRODUCT_STATE.IN_STOCK && input.buyUrl) lines.push(`${COPY.buyNow}: ${input.buyUrl}`);
  lines.push(`${COPY.seeDetails}: ${input.pageUrl}`);
  return lines.join("\n");
}

/**
 * Which-one's products (D4): the shop's recently posted products, most words shared with the message first, then the
 * most recent. `recent` is newest first and holds each product once.
 */
export function rankWhichOne(text: string | null, recent: ReadonlyArray<{ id: string; name: string }>): string[] {
  const words = new Set(tokensOf(text ?? ""));
  const overlap = (name: string) => new Set(tokensOf(name).filter((t) => words.has(t))).size;
  return recent
    .map((p, recency) => ({ id: p.id, score: overlap(p.name), recency }))
    .sort((a, b) => b.score - a.score || a.recency - b.recency)
    .slice(0, WHICH_ONE_MAX)
    .map((p) => p.id);
}

/** A reply button's label: a longer product name is cut with an ellipsis rather than by the platform (Q7). */
export function buttonTitle(name: string): string {
  const chars = [...name.trim()];
  return chars.length <= BUTTON_TITLE_MAX ? chars.join("") : `${chars.slice(0, BUTTON_TITLE_MAX - 1).join("").trimEnd()}…`;
}
