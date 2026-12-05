/** Words painted on a post picture (ai-images/social-posts D2, R7; Q48, Q54–Q55). */

export const LETTERING_ROLE = { PRICE: "price", OFFER: "offer", SHOP: "shop", OWN: "own" } as const;
export type LetteringRole = (typeof LETTERING_ROLE)[keyof typeof LETTERING_ROLE];
export const LETTERING_ROLES = Object.values(LETTERING_ROLE) as [LetteringRole, ...LetteringRole[]];

/** "Your words" (ux.md, Refused). */
export const LETTERING_OWN_MAX = 40;
/** A chip each for price, offer and shop, and the shop's own words. */
export const LETTERING_MAX_ITEMS = 4;

/**
 * What the shop picked. Only its own words cross as text: a price, an offer or the shop's name is
 * named by role and product, and the server writes the words from the live product (D2).
 */
export type LetteringChoice =
  | { role: typeof LETTERING_ROLE.PRICE | typeof LETTERING_ROLE.OFFER; productId: string }
  | { role: typeof LETTERING_ROLE.SHOP }
  | { role: typeof LETTERING_ROLE.OWN; text: string };

/** The words as resolved on the server and recorded on the run. */
export interface LetteringItem {
  role: LetteringRole;
  text: string;
}

/** One Add words chip (ux journey 2), built from the live product; the request sends it back by role. */
export interface LetteringChipDto {
  role: LetteringRole;
  productId: string | null;
  text: string;
}

/** How a lettered picture reached the shop: painted and read back, or placed by us as exact text. */
export const LETTERING_OUTCOME = { PAINTED: "painted", PLACED: "placed" } as const;
export type LetteringOutcome = (typeof LETTERING_OUTCOME)[keyof typeof LETTERING_OUTCOME];

export const LETTERING_COPY = {
  tooLong: `Keep it short: ${LETTERING_OWN_MAX} characters.`,
  notSetUp: "Words on pictures are not set up yet",
  postsOnly: "Words can be added only to a post picture",
  productMissing: "That product is not in your shop",
  noOffer: "This product has no offer today",
  plainText: "Use letters, numbers and punctuation only",
} as const;

const isRole = (value: unknown): value is LetteringRole => (LETTERING_ROLES as readonly unknown[]).includes(value);

/** A run's recorded words, parsed on read: anything unreadable is no words. */
export function readLettering(value: unknown): LetteringItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    const { role, text } = (item ?? {}) as { role?: unknown; text?: unknown };
    return isRole(role) && typeof text === "string" && text ? [{ role, text }] : [];
  });
}
