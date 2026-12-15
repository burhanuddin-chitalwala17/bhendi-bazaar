/**
 * The lengths a product's words may run to: one source for the save's schema and for the writing
 * port's reply parser, which may not import a value from `src/` (ai-listing-assist trd D6).
 */
export const PRODUCT_NAME_MIN = 2;
export const PRODUCT_NAME_MAX = 255;
export const PRODUCT_DESCRIPTION_MAX = 5000;
export const KEY_FEATURES_MAX = 5;
export const KEY_FEATURE_MAX = 500;
