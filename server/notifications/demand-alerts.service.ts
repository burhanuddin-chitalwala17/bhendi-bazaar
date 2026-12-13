import { z } from "zod";
import { bidderKey, biddingService } from "@server/bidding/bidding.service";
import { cartService } from "@server/cart/cart.service";
import { productService } from "@server/catalog/product.service";
import { promotionService } from "@server/promotions/promotion.service";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import type { JobSpec } from "@server/shared/jobs/jobs.types";
import { prisma } from "@server/shared/prisma";
import { wishlistService } from "@server/wishlist/wishlist.service";
import { BUYER_ALERT, type BuyerAlert, type MessagingSettingsDTO } from "@server/campaigns/campaigns.types";
import { alertGuardRepository } from "./alert-guard.repository";
import { alertTriggerRepository } from "./alert-trigger.repository";
import { AUDIENCE_RULE, FAN_OUT_PAGE, askersPage, audienceRule, recipientsPage } from "./audience-rules";
import { demandAlertRenders } from "./demand-alert-messages";
import { MARKETING_KIND, NOTIFICATION_AUDIENCE, eventFacts, type MarketingKind } from "./notification.types";
import { NOTIFICATIONS_COPY } from "./notifications-copy";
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

/** The shop's switch each kind answers to (D4): outbid and ending soon are both "Auctions". */
export const ALERT_SWITCH: Record<MarketingKind, BuyerAlert> = {
  [MARKETING_KIND.PRICE_DROPPED]: BUYER_ALERT.PRICE_DROP,
  [MARKETING_KIND.BACK_IN_STOCK]: BUYER_ALERT.BACK_IN_STOCK,
  [MARKETING_KIND.CART_LEFT]: BUYER_ALERT.CART_LEFT,
  [MARKETING_KIND.AUCTION_OUTBID]: BUYER_ALERT.AUCTIONS,
  [MARKETING_KIND.AUCTION_ENDING_SOON]: BUYER_ALERT.AUCTIONS,
};

// Loaded on use: campaigns reaches channels, which emits through this hub.
export async function settingsOf(orgId: string): Promise<MessagingSettingsDTO & { opens: (now: Date) => Date | null }> {
  const { messagingSettingsService } = await import("@server/campaigns/messaging-settings.service");
  const settings = await messagingSettingsService.get(orgId);
  return { ...settings, opens: (now) => messagingSettingsService.nextOpening(settings.hours, now) };
}

/** The IST day a guard counts in (Q8). */
const istDay = (now: Date) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** People each trigger names before consent: a product's savers, an auction's bidders, else the one buyer (Q21). */
async function reachOf(alerts: Fan[]): Promise<Map<string, number>> {
  const products = alerts.filter((a) => a.rule === AUDIENCE_RULE.WISHLISTERS).map((a) => a.ref);
  const saves = products.length > 0 ? await wishlistService.countSavesByProduct(products) : new Map<string, number>();
  const reach = new Map<string, number>();
  for (const a of alerts) {
    if (a.rule === AUDIENCE_RULE.WISHLISTERS) reach.set(a.triggerKey, saves.get(a.ref) ?? 0);
    else if (a.rule === AUDIENCE_RULE.BIDDERS) {
      const bids = (await biddingService.alertFacts(a.ref))?.bids ?? [];
      reach.set(a.triggerKey, new Set(bids.map((b) => bidderKey(b) ?? b.id)).size);
    } else reach.set(a.triggerKey, 1);
  }
  return reach;
}

/** Start an alert's fan-out, only for shops that turned that alert on (R1, D4; was Q13's no-words gate). */
async function fanOut(alerts: Fan[]): Promise<number> {
  // Every trigger is counted, on or off, so an alert that is off can still say what it would cost (Q21).
  const reach = await reachOf(alerts);
  await alertTriggerRepository.record(alerts.map((a) => ({ key: a.triggerKey, orgId: a.orgId, alert: ALERT_SWITCH[a.kind], reach: reach.get(a.triggerKey) ?? 0 })));
  const switches = new Map<string, MessagingSettingsDTO["alerts"]>();
  for (const orgId of new Set(alerts.map((a) => a.orgId))) switches.set(orgId, (await settingsOf(orgId)).alerts);
  const ready = alerts.filter((a) => switches.get(a.orgId)?.[ALERT_SWITCH[a.kind]]);
  if (ready.length === 0) return 0;
  await prisma.$transaction(async (tx) => {
    for (const alert of ready) await enqueue(tx, fanOutSpec, { ...alert, afterId: null });
  });
  return ready.length;
}

const paise = (n: number) => String(n);

export const demandAlertsService = {
  /**
   * Buyers who asked "Tell me when it's back" hear it in their own chat (Q12), once per product a day (Q14), when the
   * shop has Back in stock on. Their consent is that one message, so no contact or `may` is asked.
   */
  async tellAskers(orgId: string, productId: string, day: string): Promise<number> {
    const settings = await settingsOf(orgId);
    if (!settings.alerts[BUYER_ALERT.BACK_IN_STOCK]) return 0;
    const message = await demandAlertRenders[MARKETING_KIND.BACK_IN_STOCK]({ orgId, contactId: "", facts: { productId } });
    if (!message || "skip" in message) return 0;
    const { name, link } = message.whatsApp.values;
    const text = `${NOTIFICATIONS_COPY.alerts.backInStock(name)} ${link}`;
    const { inboxSendService } = await import("@server/inbox/inbox-send.service");
    let told = 0;
    for (let afterId: string | null = null; ; ) {
      const askers = await askersPage(orgId, productId, afterId);
      for (const a of askers) {
        const sent = await inboxSendService.sendAutomaticToPerson({ orgId, platform: a.platform, personKey: a.personKey, key: `alert-rs:${productId}:${day}:${a.id}`, text });
        if (sent) told += 1;
      }
      if (askers.length < FAN_OUT_PAGE) return told;
      afterId = askers[askers.length - 1].id;
    }
  },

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
  async fanOutPage(page: FanOutPayload, now = new Date()): Promise<number> {
    const settings = await settingsOf(page.orgId);
    // Switched off after the trigger: the rest of the fan-out stops too (R1).
    if (!settings.alerts[ALERT_SWITCH[page.kind]]) return 0;
    const opens = settings.opens(now);
    if (opens === null || opens > now) {
      // "Ending in an hour" is not true at the next opening, so it is dropped, not delayed (Q7).
      if (opens === null || page.kind === MARKETING_KIND.AUCTION_ENDING_SOON) return 0;
      await prisma.$transaction((tx) => enqueue(tx, fanOutSpec, page, { startAfter: opens }));
      return 0;
    }
    // Askers ride the first page, so they too wait for the shop's hours; a redelivery resends nothing (the inbox key).
    if (page.kind === MARKETING_KIND.BACK_IN_STOCK && page.afterId === null) await this.tellAskers(page.orgId, page.ref, istDay(now));
    const contactIds = await recipientsPage(page.rule, page.orgId, page.ref, page.afterId);
    const guarded = page.kind === MARKETING_KIND.PRICE_DROPPED;
    return prisma.$transaction(async (tx) => {
      let written = 0;
      for (const contactId of contactIds) {
        const key = { kind: page.kind, productId: page.ref, contactId, day: istDay(now) };
        // A redelivered page must not spend a second of the day's alerts on an event it already wrote.
        if (guarded && !(await notificationsService.hasEvent(tx, `${page.triggerKey}:${contactId}`)) && !(await alertGuardRepository.take(tx, key, settings.alertsPerProductPerDay))) continue;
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
