import { z } from "zod";
import { audienceService } from "@server/audience/audience.service";
import { biddingService } from "@server/bidding/bidding.service";
import { cartService } from "@server/cart/cart.service";
import { profileService } from "@server/identity/profile.service";
import { normalizePhone } from "@server/shared/phone";
import { wishlistService } from "@server/wishlist/wishlist.service";

/**
 * Who hears a demand alert, as a named rule (demand-alerts D2, Q6): widening auctions to followers later is a new
 * entry here, not a new path. Each rule names people by number and email; only the shop's own opted-in contacts they
 * match are written to.
 */
export const AUDIENCE_RULE = {
  WISHLISTERS: "wishlisters",
  CART_OWNER: "cartOwner",
  BIDDERS: "bidders",
  /** The one bidder a new bid took the lead from, named by their bid (R5). */
  OUTBID_BIDDER: "outbidBidder",
} as const;
export type AudienceRule = (typeof AUDIENCE_RULE)[keyof typeof AUDIENCE_RULE];
export const audienceRule = z.enum(Object.values(AUDIENCE_RULE) as [AudienceRule, ...AudienceRule[]]);

/** D2: a flash sale's wishlisters are written 500 at a time, one job per page. */
export const FAN_OUT_PAGE = 500;

type Keys = { phones: string[]; emails: string[] };

const keysOf = (people: ReadonlyArray<{ phone: string | null; email: string | null }>): Keys => ({
  phones: people.map((p) => (p.phone ? normalizePhone(p.phone) : null)).filter((p): p is string => p !== null),
  emails: people.map((p) => p.email?.trim().toLowerCase()).filter((e): e is string => !!e),
});

/** `ref` is a product id, a user id, an event id, or `<eventId>:<outbidBidId>`, by rule. */
async function keysFor(rule: AudienceRule, ref: string): Promise<Keys> {
  switch (rule) {
    case AUDIENCE_RULE.WISHLISTERS:
      return wishlistService.saverKeysOf(ref);
    case AUDIENCE_RULE.CART_OWNER:
      return profileService.reachOf([ref]);
    case AUDIENCE_RULE.BIDDERS: {
      const auction = await biddingService.alertFacts(ref);
      return keysOf(auction?.bids ?? []);
    }
    case AUDIENCE_RULE.OUTBID_BIDDER: {
      const [eventId, bidId] = ref.split(":");
      const auction = await biddingService.alertFacts(eventId);
      return keysOf(auction?.bids.filter((b) => b.id === bidId) ?? []);
    }
  }
}

/** One page of the shop's opted-in contacts a rule reaches, after `afterId` in id order. */
export async function recipientsPage(rule: AudienceRule, orgId: string, ref: string, afterId: string | null, take = FAN_OUT_PAGE): Promise<string[]> {
  return audienceService.contactsReached(orgId, await keysFor(rule, ref), afterId, take);
}

/**
 * `askedBackInStock` (D2): the chat requests for one product. They hold a one-message consent, not a contact's
 * opt-in, so they are not hub recipients; unit 2 sends them in their chat (Q12).
 */
export async function askersPage(orgId: string, productId: string, afterId: string | null, take = FAN_OUT_PAGE) {
  return audienceService.backInStockAskers(orgId, productId, afterId, take);
}

/** A rule's people across the shop: everyone it names before consent, and the opted-in contacts among them. */
export interface ShopReach {
  people: number;
  optedIn: number;
}

/** Who each shop-wide rule reaches now: "for your <n> wishlisters" and the estimate's scale (demand-alerts D4, Q21). */
export async function shopReach(orgId: string): Promise<Record<"wishlisters" | "cartOwner" | "bidders", ShopReach>> {
  const ofAccounts = async (userIds: string[]) => ({ people: userIds.length, optedIn: await audienceService.countReached(orgId, await profileService.reachOf(userIds)) });
  const [wishlisters, cartOwner, bidders] = await Promise.all([
    wishlistService.saversOf(orgId).then(ofAccounts),
    cartService.holdersOf(orgId).then(ofAccounts),
    biddingService.bidderReach(orgId).then(async ({ people, ...keys }) => ({ people, optedIn: await audienceService.countReached(orgId, keys) })),
  ]);
  return { wishlisters, cartOwner, bidders };
}
