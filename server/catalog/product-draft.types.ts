import type { ProductFlag } from "@server/catalog/product.flags";
import type { ProductMediaInput } from "@server/catalog/media";
import type { SuggestionMarks } from "@server/catalog/suggestion-marks.types";

/** The form's steps, a closed set: where a draft was last left (listing-drafts Q24, D10). */
export const DRAFT_STEPS = ["photos", "what", "price", "details", "review"] as const;
export type DraftStep = (typeof DRAFT_STEPS)[number];

/** What Put on sale needs, in programme Q12's order, which is the order a refusal lists them in (D12). */
export const SALE_ITEM = {
  PHOTO: "photo",
  NAME: "name",
  CATEGORY: "category",
  PRICE: "price",
  STOCK: "stock",
  WEIGHT: "weight",
  DESCRIPTION: "description",
} as const;
export type SaleItem = (typeof SALE_ITEM)[keyof typeof SALE_ITEM];

/** Why a missing item cannot be fixed on the form alone (ux.md S3): the shop has nowhere to keep stock. */
export const PUT_ON_SALE_REASON = { NO_PICKUP_ADDRESS: "no_pickup_address" } as const;
export type PutOnSaleReason = (typeof PUT_ON_SALE_REASON)[keyof typeof PUT_ON_SALE_REASON];

/** ux.md S2, S4 and S5: the words a draft command's refusal carries. */
export const DRAFT_MESSAGE = {
  REMOVED: "This draft was removed on another device.",
  PUT_ON_SALE_ELSEWHERE: "This was put on sale on another device. Your changes here aren't saved yet.",
  ALREADY_ON_SALE: "This is already on sale.",
  CANNOT_REMOVE: "This was put on sale, so it can't be removed. Archive it instead to take it off sale.",
  USE_THE_DRAFT_SAVE: "This is a draft. Use the draft save.",
  NOTHING_TO_SAVE: "A draft is made by its first change.",
  SALE_ABOVE_PRICE: "The sale price must be below the price.",
  CLIENT_ID_TAKEN: "That draft id is already in use.",
} as const;

/** The fields a draft may hold, each optional: absent leaves it, `null` or blank clears it. Money in rupees as typed. */
export interface ProductDraftFields {
  name?: string;
  description?: string;
  price?: number | null;
  /** Checked against the price and the shop's ceiling, never stored: a markdown is an offer, and an offer cannot name a draft (Q32). */
  salePrice?: number;
  currency?: string;
  categoryId?: string | null;
  tags?: string[];
  flags?: ProductFlag[];
  /** The whole gallery, which may be empty: a draft needs no photo until Put on sale. */
  media?: ProductMediaInput[];
  weight?: number | null;
  /** The whole list of locations the stock is kept at; a quantity of zero is a recorded row (Q2). */
  stockLocations?: Array<{ orgAddressId: string; quantity: number; seenQuantity?: number }>;
  sku?: string;
  mrp?: number | null;
  barcode?: string;
  keyFeatures?: string[];
  lowStockThreshold?: number;
  kind?: string | null;
  familyId?: string | null;
  brandId?: string | null;
  facts?: Record<string, string | number | boolean | null | undefined>;
  measurements?: Record<string, number | null | undefined>;
  draftStep?: DraftStep;
  /** "Use this" marks a field the server did not fill; each id is checked against this product's own replies (ai-listing-assist D15). */
  suggestionMarks?: SuggestionMarks;
  /** The device's count of seconds spent, for the measure row (D14). */
  activeSeconds?: number;
  /** The step changed with this save, which is when completeness is asked for (D15). */
  stepChanged?: boolean;
}

export interface ProductDraftCreate extends ProductDraftFields {
  /** Start from one of the shop's own products (copy-product R2): its description, category, tags, flags and answers. */
  copyFrom?: string;
  /** The device's own id for this create: a repeat of it (a retry after a timeout) returns the draft already made, never a second. */
  clientId?: string;
}

export interface ProductDraftSave extends ProductDraftFields {
  /** The version the device holds; it adopts the one each save returns, so its own saves never conflict. */
  seenVersion: number;
}

export interface PutOnSaleInput {
  seenVersion: number;
  /** Rupees as typed; made a markdown once the product is on sale (Q32). */
  salePrice?: number;
  /** The marketplaces already kept by the route layer (sale-preview D2); catalog only carries the names into the sale's job. */
  startListings?: readonly string[];
}

/** What Put on sale carried to each marketplace, composed by the route from channels' `keep` (sale-preview D2). */
export interface PutOnSaleChannelsDTO {
  kept: string[];
  dropped: Array<{ channel: string; reason: string }>;
}

/** What a draft create or save answers: the device adopts `version` (product-form Q35 as amended). The form's whole draft read is U10's `ProductDraftDTO`. */
export interface DraftSavedDTO {
  id: string;
  version: number;
  lastEditedAt: Date;
  draftStep: DraftStep | null;
  putOnSaleAt: null;
}

/** `onSale` with the product, or `missing` with each item keys in programme Q12's order and an optional reason (ux.md S3). */
export type PutOnSaleResult =
  | {
      status: "onSale";
      product: { id: string; slug: string; name: string; price: number; thumbnail: string; version: number; stock: number };
      /** Each marketplace kept or dropped with its reason; set by the route, which composes channels' `keep` (sale-preview D2). */
      channels?: PutOnSaleChannelsDTO;
    }
  | { status: "missing"; missing: SaleItem[]; reason?: PutOnSaleReason };

/** What the repository's Put on sale answers: the result, and the marks the draft held as it went on sale, for the outcome counts (ai-listing-assist D17). Never sent to the device. */
export type PutOnSaleWritten = PutOnSaleResult & { clearedMarks: SuggestionMarks; current?: SuggestedFieldValues };

/** The four suggestible fields as the product held them when it went on sale, which the outcome compares with the replies. */
export interface SuggestedFieldValues {
  name: string | null;
  description: string | null;
  keyFeatures: string[];
  categoryId: string | null;
}
