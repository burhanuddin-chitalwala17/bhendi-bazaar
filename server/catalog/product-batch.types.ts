import type { SaleItem } from "@server/catalog/product-draft.types";

/** What a batch's queue row shows of its product (bulk-photo-drop D6). `version` is the one a save is compared against. */
export interface BatchProductSummary {
  id: string;
  name: string | null;
  thumbnail: string | null;
  /** The saved description, for the chat's live preview panel (sale-preview Q1); never an answer. */
  description?: string | null;
  /** The gallery in order, so a preview shows every photo, not just the cover (auto-listing). */
  media?: Array<{ kind: string; ref: string; isThumbnail: boolean }>;
  keyFeatures?: string[];
  /** Packed weight in kilograms, as stored; null until set. */
  weight?: number | null;
  /** Paise; null until one is set. A row says it once a price was confirmed (B6, A7). */
  price: number | null;
  version: number;
  onSale: boolean;
  /** The category it is in, for "Same as…" to offer the shop's latest in it first (listing-chat D6). */
  categoryId?: string | null;
  /** Fields still holding a suggestion nobody has checked (ai-listing-assist D15); the ready line says how many. */
  marked?: number;
  /** The stock rows it holds, so a numbers set on a product on sale can name the count the shop saw (listing-chat D7). */
  stock?: Array<{ orgAddressId: string; quantity: number }>;
  /** What Put on sale would still refuse for, in programme Q12's order. */
  missing: SaleItem[];
}

/** What a batch's cards and writes read of a product beyond its row: the type, the answers, the money and the stock rows (bulk-photo-drop D7, D8). Server-side only. */
export interface BatchProductBasis extends BatchProductSummary {
  productType: string | null;
  kind: string | null;
  categoryId: string | null;
  mrpPaise: number | null;
  /** Kilograms. */
  weight: number | null;
  facts: Record<string, unknown>;
  measurements: Record<string, unknown>;
  stock: Array<{ orgAddressId: string; quantity: number }>;
}

/** The on-sale price range of a category, in paise: how many products it rests on and the 5th and 95th percentile (bulk-photo-drop D8). */
export interface CategoryPriceRange {
  categoryId: string;
  name: string;
  products: number;
  low: number;
  high: number;
}
