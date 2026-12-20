import type { FeedPlace } from "@server/listing/shopfront-feed.types";

import type { MarketplaceChannel } from "./channel-connection.types";
import type { ListingStatusDTO } from "./platform-listing.types";

/**
 * "Where it will sell" (sale-preview D1): what each place would make of one product, read before Put on sale and again
 * after it. Nothing here is a token or a marketplace's own text.
 */

/**
 * A marketplace row's state. `READY` and `NEEDS` are advice about the product's facts (ADR-0053); the rest are reasons the
 * place cannot take it from here (`HARD_REASONS`) or could not be read just now.
 */
export const SELL_STATE = {
  READY: "ready",
  NEEDS: "needs",
  /** Flipkart's products are made in its Seller Hub (`listingRules.canCreate` is false). */
  MADE_IN_HUB: "made_in_hub",
  /** The product is in a family, and a marketplace lists a family together. */
  FAMILY: "family",
  /** Nothing maps this kind of product to a marketplace type. */
  NO_CATEGORY: "no_category",
  /** The shop has no Channels plan. */
  LOCKED: "locked",
  /** The connection has lapsed or was removed. */
  RECONNECT: "reconnect",
  /** Its state could not be read just now; the other rows still return. */
  UNREAD: "unread",
} as const;
export type SellState = (typeof SELL_STATE)[keyof typeof SELL_STATE];

/** The states that drop a channel at Put on sale; `NEEDS` and `UNREAD` never do (ADR-0053; the job checks again). */
export const HARD_REASONS: readonly SellState[] = [
  SELL_STATE.MADE_IN_HUB, SELL_STATE.FAMILY, SELL_STATE.NO_CATEGORY, SELL_STATE.LOCKED, SELL_STATE.RECONNECT,
];
export type HardReason = typeof SELL_STATE.MADE_IN_HUB | typeof SELL_STATE.FAMILY | typeof SELL_STATE.NO_CATEGORY | typeof SELL_STATE.LOCKED | typeof SELL_STATE.RECONNECT;

/** How many missing facts a row names before "+{n} more" (ux.md P3 Long content). */
export const NEEDS_SHOWN = 5;

export interface MarketplacePlaceDTO {
  channel: MarketplaceChannel;
  label: string;
  state: SellState;
  /** For `NEEDS`: the facts it still asks, as readiness words them, at most `NEEDS_SHOWN`. */
  needs: string[];
  /** For `NEEDS`: how many more there are beyond `needs`. */
  moreNeeds: number;
  /** Where its listing stands now, or null when there is none to read (a draft, or never sent). */
  status: ListingStatusDTO | null;
}

export interface SellPlacesDTO {
  productId: string;
  /** Fields still holding a suggestion nobody has checked (R11). */
  marked: number;
  /** Bhendi-Bazaar.Com is always on and has no row of its own. */
  marketplaces: MarketplacePlaceDTO[];
  /** Every shopfront feed with this shop's setting and, when on, whether this product is in it and why not. */
  feeds: FeedPlace[];
}

/** One channel Put on sale did not carry, and why (D2). */
export interface DroppedChannelDTO {
  channel: MarketplaceChannel;
  reason: HardReason;
}

/** What `keep` made of the channels asked for one product. */
export interface KeptChannelsDTO {
  productId: string;
  kept: MarketplaceChannel[];
  dropped: DroppedChannelDTO[];
}

/** The device's unsaved values for the preview read (Q12): only what the places are judged on. */
export interface SellPlacesPreviewInput {
  categoryId: string;
  kind?: string | null;
  familyId?: string | null;
  brandId?: string | null;
  facts?: Record<string, string | number | boolean | null | undefined>;
  description?: string;
  /** Photograph addresses, gallery order. */
  photos?: string[];
}

