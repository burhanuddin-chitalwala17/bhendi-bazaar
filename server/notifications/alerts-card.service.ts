import { audienceService } from "@server/audience/audience.service";
import { biddingService } from "@server/bidding/bidding.service";
import { BUYER_ALERT, type BuyerAlert } from "@server/campaigns/campaigns.types";
import { productService } from "@server/catalog/product.service";
import { shopBuyersService } from "@server/checkout/shop-buyers.service";
import { attributeOrders, monthEstimatePaise, type AlertSend, type BuyerOrder } from "./alert-figures";
import { alertTriggerRepository } from "./alert-trigger.repository";
import { AUDIENCE_RULE, shopReach } from "./audience-rules";
import { ALERT_SWITCH, settingsOf } from "./demand-alerts.service";
import { notificationRepository } from "./notification.repository";
import {
  ALERT_OUTCOME,
  ALERTS_STATE,
  DELIVERY_STATE,
  MARKETING_KIND,
  type AlertActivityItemDTO,
  type AlertOutcome,
  type AlertsCardDTO,
  type EventFacts,
  type MarketingKind,
  type MarketingSkip,
} from "./notification.types";

/** The shop-wide rule each row's audience is counted by (D2). */
const RULE_OF = {
  [BUYER_ALERT.PRICE_DROP]: AUDIENCE_RULE.WISHLISTERS,
  [BUYER_ALERT.BACK_IN_STOCK]: AUDIENCE_RULE.WISHLISTERS,
  [BUYER_ALERT.CART_LEFT]: AUDIENCE_RULE.CART_OWNER,
  [BUYER_ALERT.AUCTIONS]: AUDIENCE_RULE.BIDDERS,
} as const satisfies Record<BuyerAlert, string>;

const DAY_MS = 86_400_000;
const WINDOW_DAYS = 30;
const kindsOf = (alert: BuyerAlert) => Object.values(MARKETING_KIND).filter((k) => ALERT_SWITCH[k] === alert);
const factOf = (facts: unknown, key: string): string | null => {
  const value = facts && typeof facts === "object" ? (facts as EventFacts)[key] : undefined;
  return typeof value === "string" ? value : null;
};

/** The products each event was about; null for a cart, whose lines are gone once ordered (Q20). */
async function productsOf(events: ReadonlyArray<{ eventKey: string; kind: string; facts: unknown }>): Promise<Map<string, string[] | null>> {
  const auctionIds = events.flatMap((e) => (e.kind === MARKETING_KIND.AUCTION_OUTBID || e.kind === MARKETING_KIND.AUCTION_ENDING_SOON ? [factOf(e.facts, "eventId")] : []));
  const auctions = await biddingService.productsOfEvents([...new Set(auctionIds.filter((id): id is string => id !== null))]);
  return new Map(
    events.map((e) => {
      if (e.kind === MARKETING_KIND.CART_LEFT) return [e.eventKey, null];
      const auction = factOf(e.facts, "eventId");
      const productId = auction ? auctions.get(auction) : factOf(e.facts, "productId");
      return [e.eventKey, productId ? [productId] : []];
    }),
  );
}

type AlertEvent = Awaited<ReturnType<typeof notificationRepository.eventsWithDeliveries>>[number];

/** The shop's paid orders of the last 30 days matched to the alerts that led to them (Q20). */
async function ordersByAlert(orgId: string, events: AlertEvent[], since: Date): Promise<Map<string, BuyerOrder[]>> {
  const sent = events.flatMap((e) => {
    const d = e.deliveries.find((x) => x.state === DELIVERY_STATE.SENT);
    return d ? [{ event: e, contactId: d.recipientId, at: d.at }] : [];
  });
  if (sent.length === 0) return new Map();
  const [orders, reach, products] = await Promise.all([
    shopBuyersService.ordersSince(orgId, since),
    audienceService.reachOfContacts(orgId, [...new Set(sent.map((s) => s.contactId))]),
    productsOf(sent.map((s) => s.event)),
  ]);
  const sends: AlertSend[] = sent.map((s) => ({
    eventKey: s.event.eventKey,
    at: s.at,
    phone: reach.get(s.contactId)?.phone ?? null,
    email: reach.get(s.contactId)?.email ?? null,
    productIds: products.get(s.event.eventKey) ?? [],
  }));
  return attributeOrders(sends, orders);
}

/** A sent delivery wins; one still going is waiting; otherwise the last to settle says why (ux.md "Alert activity"). */
function outcomeOf(deliveries: AlertEvent["deliveries"]): { outcome: AlertOutcome; reason: MarketingSkip | null } {
  if (deliveries.some((d) => d.state === DELIVERY_STATE.SENT)) return { outcome: ALERT_OUTCOME.SENT, reason: null };
  if (deliveries.length === 0 || deliveries.some((d) => d.state === DELIVERY_STATE.PENDING)) return { outcome: ALERT_OUTCOME.WAITING, reason: null };
  const last = [...deliveries].sort((a, b) => b.at.getTime() - a.at.getTime())[0];
  if (last.state === DELIVERY_STATE.SKIPPED) return { outcome: ALERT_OUTCOME.SKIPPED, reason: (last.reason as MarketingSkip | null) ?? null };
  return { outcome: ALERT_OUTCOME.FAILED, reason: null };
}

/** "Alerts to buyers" and its activity sheet: what the alerts did and would cost (demand-alerts ux.md, D4, Q19). */
export const alertsCardService = {
  /**
   * "Alerts to buyers" (ux.md state matrix): what holds WhatsApp for all four, then each switch with its last 30 days
   * (sent, orders) and what a month of it would cost (D4, D6, Q19).
   */
  async card(orgId: string, now = new Date()): Promise<AlertsCardDTO> {
    const since = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
    // Loaded on use, as `settingsOf`: campaigns and channels reach this hub.
    const [{ whatsAppReady }, { whatsAppSendService }] = await Promise.all([import("@server/channels/whatsapp-ready.service"), import("@server/campaigns/whatsapp-send.service")]);
    const [settings, connected, spend, sent, events, reach, audience] = await Promise.all([
      settingsOf(orgId),
      whatsAppReady(orgId),
      whatsAppSendService.spendThisMonth(orgId, now),
      notificationRepository.sentByKind(orgId, Object.values(MARKETING_KIND), since),
      notificationRepository.eventsWithDeliveries(orgId, Object.values(MARKETING_KIND), { since, sentOnly: true }),
      alertTriggerRepository.reachSince(orgId, since),
      shopReach(orgId),
    ]);
    const orders = await ordersByAlert(orgId, events, since);
    const kindOf = new Map(events.map((e) => [e.eventKey, e.kind as MarketingKind]));
    // Campaigns' own rule: an unanswered limit step holds every send, as a spent limit does (whatsapp-sending R2).
    const atLimit = !settings.limitSet || (spend.limitPaise !== null && spend.spentPaise + spend.reservedPaise >= spend.limitPaise);
    return {
      state: !connected ? ALERTS_STATE.NOT_CONNECTED : atLimit ? ALERTS_STATE.AT_LIMIT : ALERTS_STATE.READY,
      rows: Object.values(BUYER_ALERT).map((alert) => ({
        alert,
        on: settings.alerts[alert],
        sent30: kindsOf(alert).reduce((n, k) => n + (sent.get(k) ?? 0), 0),
        orders30: [...orders].reduce((n, [key, list]) => n + (ALERT_SWITCH[kindOf.get(key) as MarketingKind] === alert ? list.length : 0), 0),
        audience: audience[RULE_OF[alert]].optedIn,
        estimatePaise: monthEstimatePaise(reach.get(alert) ?? 0, audience[RULE_OF[alert]]),
      })),
    };
  },

  /** One switch (D4); answers the card as it now stands. */
  async setSwitch(orgId: string, actorId: string, alert: BuyerAlert, on: boolean): Promise<AlertsCardDTO> {
    const { messagingSettingsService } = await import("@server/campaigns/messaging-settings.service");
    await messagingSettingsService.setAlert(orgId, actorId, alert, on);
    return this.card(orgId);
  },

  /** The activity sheet from a row: its last alerts, each sent, waiting, skipped with why, or failed, and its orders (ux.md journey 2). */
  async activity(orgId: string, alert: BuyerAlert, now = new Date(), take = 30): Promise<AlertActivityItemDTO[]> {
    const since = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
    const kinds = kindsOf(alert);
    const recent = await notificationRepository.eventsWithDeliveries(orgId, kinds, { take });
    // Only the shown buyers' sends can claim an order, but all of theirs, so the latest alert still wins.
    const buyers = [...new Set(recent.flatMap((e) => e.deliveries.map((d) => d.recipientId)))];
    const window = await notificationRepository.eventsWithDeliveries(orgId, Object.values(MARKETING_KIND), { since, sentOnly: true, recipientIds: buyers });
    // Matched across every alert, so an order counts once, for the latest alert of any kind before it (Q20).
    const [orders, products] = await Promise.all([ordersByAlert(orgId, window, since), productsOf(recent)]);
    const names = new Map((await productService.alertFacts([...new Set([...products.values()].flatMap((ids) => ids ?? []))])).map((p) => [p.id, p.name]));
    return recent.map((e) => ({
      id: e.eventKey,
      at: e.createdAt.toISOString(),
      product: names.get(products.get(e.eventKey)?.[0] ?? "") ?? null,
      ...outcomeOf(e.deliveries),
      orders: (orders.get(e.eventKey) ?? []).map((o) => o.code),
    }));
  },
};
