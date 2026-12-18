/**
 * The fields of a product that may still hold an AI suggestion, and the map that says which
 * (ai-listing-assist D15). A mark names the `Writing` row whose value the field holds, so an outcome
 * is judged against that reply and never "the latest row".
 */
export const SUGGESTION_FIELDS = ["name", "description", "keyFeatures", "categoryId"] as const;
export type SuggestionField = (typeof SUGGESTION_FIELDS)[number];

export type SuggestionMarks = Partial<Record<SuggestionField, string>>;

/** What a suggestion may fill; price, MRP, stock, weight, brand, barcode, SKU and answers have no key here (A7). */
export interface SuggestionFill {
  name?: string;
  description?: string;
  keyFeatures?: string[];
  categoryId?: string;
}

export const MARKS_MESSAGE = {
  NOT_YOURS: "A suggestion mark does not belong to this product.",
  NO_PRODUCT_YET: "A new draft has no suggestion to mark.",
} as const;
