import type { ShopfrontChannel } from "./shopfront-feed";

/** Why a product is left out of a shopfront channel's feed: the one rule `buildFeed` and "Where it will sell" both ask (sale-preview D1). */
export const FEED_GAP = {
  /** The channel's category map says this kind of product is not sold there. */
  NOT_SOLD: "not_sold",
  NO_PHOTO: "no_photo",
  NO_DESCRIPTION: "no_description",
  /** Meta requires a category where Google infers one. */
  NO_CATEGORY: "no_category",
} as const;
export type FeedGap = (typeof FEED_GAP)[keyof typeof FEED_GAP];

/** A feed's place for one product, from the shop's setting and the product itself. */
export const FEED_STATE = { INCLUDED: "included", NOT_IN_FEED: "not_in_feed", OFF: "off", LOCKED: "locked" } as const;
export type FeedState = (typeof FEED_STATE)[keyof typeof FEED_STATE];

export interface FeedPlace {
  channel: ShopfrontChannel;
  state: FeedState;
  /** Set only for `NOT_IN_FEED`. */
  gap: FeedGap | null;
  /** Set only for `INCLUDED`: the feed says "out of stock" for it. */
  outOfStock: boolean;
}
