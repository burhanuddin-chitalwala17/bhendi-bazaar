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


/** Why a marketplace was not carried at a bulk Put on sale: a hard reason, or the facts it still asks (D5; only the bulk route drops for these). */
export type BulkDropReason = Exclude<SellState, typeof SELL_STATE.READY>;

/** What a bulk Put on sale carried to each marketplace for one product: only those it is ready for (D5, spec A9). */
export interface BulkKeptDTO {
  productId: string;
  kept: MarketplaceChannel[];
  dropped: Array<{ channel: MarketplaceChannel; reason: BulkDropReason }>;
}

/** B7's count for one marketplace over the products about to go on sale (sale-preview D5). */
export interface BulkPlaceDTO {
  channel: MarketplaceChannel;
  label: string;
  /** Products it would be started for. */
  ready: number;
  /** Products that still need facts for it: not started, and the shop can send them from the listing later. */
  needs: number;
  /** Products it cannot take from here (made in its hub, a family, no category, a lapsed connection). */
  unavailable: number;
  /** The shop has no Channels plan: B7 says so, with today's plan sheet. */
  locked: boolean;
}

export interface BulkPlacesDTO {
  /** The products counted. */
  products: number;
  marketplaces: BulkPlaceDTO[];
}

/** What the chat's "Save and send to {marketplace}" answers beside the saved set (D6). */
export interface ChatSendDTO {
  /** Null when nothing was asked, the set did not save, or the product is not on sale. */
  sent: KeptChannelsDTO | null;
  /** The send could not be queued just now; the set is saved ("couldn't be reached — we'll try again"). */
  sendFailed: boolean;
}

/** One issue a marketplace turned a listing down for, and the fact that answers it (D6). `fact` null: the listing screen opens instead. */
export interface RefusalIssueDTO {
  message: string;
  fact: string | null;
}

export interface ListingRefusalDTO {
  channel: MarketplaceChannel;
  label: string;
  issues: RefusalIssueDTO[];
}
