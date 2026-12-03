import { z } from "zod";
import { biddingService } from "@server/bidding/bidding.service";
import { cartService } from "@server/cart/cart.service";
import { productService } from "@server/catalog/product.service";
import { promotionService } from "@server/promotions/promotion.service";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import type { JobSpec } from "@server/shared/jobs/jobs.types";
import { prisma } from "@server/shared/prisma";
import { wishlistService } from "@server/wishlist/wishlist.service";
import { AUDIENCE_RULE, FAN_OUT_PAGE, audienceRule, recipientsPage } from "./audience-rules";
import { marketingMessages } from "./marketing-messages";
import { MARKETING_KIND, NOTIFICATION_AUDIENCE, eventFacts, type MarketingKind } from "./notification.types";
import { notificationsService } from "./notifications.service";

const marketingKind = z.enum(Object.values(MARKETING_KIND) as [MarketingKind, ...MarketingKind[]]);

export const fanOutPayload = z.object({
  kind: marketingKind,
  orgId: z.string(),
  rule: audienceRule,
  ref: z.string(),
  facts: eventFacts,
  /** One per real-world happening; each recipient's event key is this plus the contact (R6: once). */
  triggerKey: z.string().max(160),
  afterId: z.string().nullable(),
});
export type FanOutPayload = z.infer<typeof fanOutPayload>;

/** One page of one alert's recipients (D2); queued by a trigger, then by itself while pages are full. */
export const fanOutSpec: JobSpec<FanOutPayload> = { type: "alerts.fan-out", schema: fanOutPayload, group: (p) => p.orgId };

type Fan = Omit<FanOutPayload, "afterId">;

/**
 * Start an alert's fan-out. A kind with no words yet writes nothing (Q13): until unit 2's switches, re-check and words,
 * no shop's buyers are written to.
 */
async function fanOut(alerts: Fan[]): Promise<number> {
  const ready = alerts.filter((a) => marketingMessages.of(a.kind));
  if (ready.length === 0) return 0;
  await prisma.$transaction(async (tx) => {
    for (const alert of ready) await enqueue(tx, fanOutSpec, { ...alert, afterId: null });
  });
  return ready.length;
}

const paise = (n: number) => String(n);

export const demandAlertsService = {
  /** List prices that fell: a drop is the effective price falling, offers counted (R2, ADR-0018). */
  async priceCut(jobId: string, cuts: ReadonlyArray<{ productId: string; fromPaise: number; toPaise: number }>): Promise<number> {
    const products = await productService.alertFacts(cuts.map((c) => c.productId));
    const from = new Map(cuts.map((c) => [c.productId, c.fromPaise]));
    const [before, now] = await Promise.all([
      promotionService.effectivePrices(products.map((p) => ({ ...p, price: from.get(p.id) ?? p.price }))),
      promotionService.effectivePrices(products),
    ]);
    return fanOut(
      products.flatMap((p) => {
        const was = before.get(p.id) ?? 0;
        const is = now.get(p.id) ?? 0;
        if (is >= was) return [];
        return [{ kind: MARKETING_KIND.PRICE_DROPPED, orgId: p.orgId, rule: AUDIENCE_RULE.WISHLISTERS, ref: p.id, facts: { productId: p.id, fromPaise: paise(was), toPaise: paise(is) }, triggerKey: `pc:${jobId}:${p.id}` }];
      }),
    );
  },

  /**
   * An offer at its start (hazard: an offer on the clock): every saved product of its shop priced with and without
   * it; those it lowered alert their wishlisters (R2). A flash sale on 500 products is one job per product's page.
   */
  async offerStarted(promotionId: string, startsAt: string): Promise<number> {
    const offer = await promotionService.liveOffer(promotionId);
    // A save that moved the start queued its own check; this one is stale (review).
    if (!offer || offer.startsAt.toISOString() !== startsAt) return 0;
    const products = await productService.alertFacts(await wishlistService.listSavedProductIds(offer.orgId ?? undefined));
    const [without, withIt] = await Promise.all([
      promotionService.effectivePrices(products, { withoutPromotionId: promotionId }),
      promotionService.effectivePrices(products),
    ]);
    const at = new Date(startsAt).getTime();
    return fanOut(
      products.flatMap((p) => {
        const was = without.get(p.id) ?? 0;
        const is = withIt.get(p.id) ?? 0;
        if (is >= was) return [];
        return [{ kind: MARKETING_KIND.PRICE_DROPPED, orgId: p.orgId, rule: AUDIENCE_RULE.WISHLISTERS, ref: p.id, facts: { productId: p.id, fromPaise: paise(was), toPaise: paise(is) }, triggerKey: `po:${promotionId}:${at}:${p.id}:${is}` }];
      }),
    );
  },

  /** Products back from none (R3): their wishlisters, once per restock (the job is the restock). */
  async restocked(jobId: string, productIds: readonly string[]): Promise<number> {
    const products = (await productService.alertFacts(productIds)).filter((p) => p.onHand > 0);
    // Keyed by the product's day, not the job: two restocks racing from none each enqueue one (Q14).
    const day = new Date().toISOString().slice(0, 10);
    return fanOut(
      products.map((p) => ({ kind: MARKETING_KIND.BACK_IN_STOCK, orgId: p.orgId, rule: AUDIENCE_RULE.WISHLISTERS, ref: p.id, facts: { productId: p.id }, triggerKey: `rs:${p.id}:${day}` })),
    );
  },

  /** A cart unchanged for an hour (R4): one alert per shop whose products it holds. A newer version, or an empty cart, is not left. */
  async cartLeft(cartId: string, version: number): Promise<number> {
    const cart = await cartService.leftFacts(cartId);
    if (!cart || cart.version !== version) return 0;
    return fanOut(
      cart.orgIds.map((orgId) => ({ kind: MARKETING_KIND.CART_LEFT, orgId, rule: AUDIENCE_RULE.CART_OWNER, ref: cart.userId, facts: { cartId }, triggerKey: `cl:${cartId}:${version}:${orgId}` })),
    );
  },

  /** The bidder a new bid took the lead from, at once (R5), while the auction runs. */
  async outbid(eventId: string, bidId: string, outbidBidId: string): Promise<number> {
    const auction = await biddingService.alertFacts(eventId);
    if (!auction?.live) return 0;
    return fanOut([
      { kind: MARKETING_KIND.AUCTION_OUTBID, orgId: auction.orgId, rule: AUDIENCE_RULE.OUTBID_BIDDER, ref: `${eventId}:${outbidBidId}`, facts: { eventId, bidId }, triggerKey: `ob:${bidId}` },
    ]);
  },

  /** An hour before the close it was scheduled for (R5); an auction moved, closed or called off alerts nobody. */
  async endingSoon(eventId: string, endAt: string): Promise<number> {
    const auction = await biddingService.alertFacts(eventId);
    if (!auction?.live || auction.endAt.toISOString() !== endAt) return 0;
    return fanOut([
      { kind: MARKETING_KIND.AUCTION_ENDING_SOON, orgId: auction.orgId, rule: AUDIENCE_RULE.BIDDERS, ref: eventId, facts: { eventId }, triggerKey: `es:${eventId}:${new Date(endAt).getTime()}` },
    ]);
  },

  /**
   * One page: an event per contact, keyed per (happening, contact), so a redelivered page writes nothing twice; a full
   * page queues the next in the same transaction (D2). Answers how many events were new.
   */
  async fanOutPage(page: FanOutPayload): Promise<number> {
    const contactIds = await recipientsPage(page.rule, page.orgId, page.ref, page.afterId);
    return prisma.$transaction(async (tx) => {
      let written = 0;
      for (const contactId of contactIds) {
        const rows = await notificationsService.emit(tx, {
          kind: page.kind,
          orgId: page.orgId,
          audience: NOTIFICATION_AUDIENCE.BUYER,
          recipientRef: contactId,
          facts: page.facts,
          eventKey: `${page.triggerKey}:${contactId}`,
        });
        if (rows > 0) written += 1;
      }
      if (contactIds.length === FAN_OUT_PAGE) await enqueue(tx, fanOutSpec, { ...page, afterId: contactIds[contactIds.length - 1] });
      return written;
    });
  },
};
