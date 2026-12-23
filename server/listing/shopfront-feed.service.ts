import { channelMapRepository } from "./channel-map.repository";
import { enabledChannels } from "./channel-readiness";
import type { BuiltField } from "./field-map.types";
import { listingBuildService, type ListingSource } from "./listing-build.service";
import { orgChannelRepository } from "./org-channel.repository";
import { SHOPFRONT_CHANNELS, categoryFor, feedGap, isBuyable, isFetchableRef, type CategoryRule, type ShopfrontChannel } from "./shopfront-feed";
import { FEED_STATE, type FeedPlace } from "./shopfront-feed.types";

/** What a feed's place for one product is judged on: its type, words, photograph addresses and stock (sale-preview D1). */
export interface FeedSubject {
  id: string;
  productType: string | null;
  kind: string | null;
  description: string;
  photoRefs: readonly string[];
  stock: number;
  biddingHeld: boolean;
}

/**
 * The two channel questions a feed asks ([shopfront-feeds](../../docs/specs/shopfront-feeds/)
 * D6, D7): which shops have said yes, and what the channel calls each type.
 */
export const shopfrontFeedService = {
  /** An absent row is off, so a shop never asked is never published (spec R5). */
  async orgsSellingOn(channel: ShopfrontChannel): Promise<string[]> {
    return await orgChannelRepository.orgsWith(channel);
  },

  /** The channel's own rows, never another's, so either can move alone (ADR-0045). */
  async categoryRules(channel: ShopfrontChannel): Promise<CategoryRule[]> {
    const { categories } = await channelMapRepository.byChannel(channel);
    return categories;
  },

  /** Each product's built attributes for its channel category, the whole feed's inputs read once (field-maps R5). */
  async attributes(channel: ShopfrontChannel, items: ReadonlyArray<{ product: ListingSource; channelType: string }>): Promise<Map<string, BuiltField[]>> {
    const { built } = await listingBuildService.build(channel, items);
    return new Map([...built].map(([id, listing]) => [id, listing.fields]));
  },

  /**
   * Where each product stands in each shopfront feed for this shop (sale-preview D1): the shop's setting, then the rule the feed itself
   * applies (`feedGap`). `plan` says whether the shop holds Channels, which the feed requires of every shop in it (feature-access D10).
   * Two reads however many products: the shop's channels and the category rows of the types asked about.
   */
  async placesFor(orgId: string, plan: boolean, subjects: readonly FeedSubject[]): Promise<Map<string, FeedPlace[]>> {
    const on = new Set(enabledChannels(await orgChannelRepository.forOrg(orgId)));
    const types = subjects.flatMap((s) => (s.productType ? [s.productType] : []));
    const rules = new Map<ShopfrontChannel, CategoryRule[]>();
    for (const channel of SHOPFRONT_CHANNELS) {
      if (on.has(channel) && plan) rules.set(channel, await channelMapRepository.categoryRulesFor(channel, types));
    }
    return new Map(subjects.map((subject) => [subject.id, SHOPFRONT_CHANNELS.map((channel): FeedPlace => {
      if (!on.has(channel)) return { channel, state: FEED_STATE.OFF, gap: null, outOfStock: false };
      if (!plan) return { channel, state: FEED_STATE.LOCKED, gap: null, outOfStock: false };
      const verdict = categoryFor(rules.get(channel) ?? [], subject.productType, subject.kind);
      const gap = feedGap(channel, {
        sold: verdict.sold, category: verdict.sold ? verdict.category : null,
        photos: subject.photoRefs.filter(isFetchableRef).length, description: subject.description,
      });
      return gap
        ? { channel, state: FEED_STATE.NOT_IN_FEED, gap, outOfStock: false }
        : { channel, state: FEED_STATE.INCLUDED, gap: null, outOfStock: !isBuyable({ stock: subject.stock, biddingSlug: subject.biddingHeld ? "held" : null }) };
    })]));
  },
};
