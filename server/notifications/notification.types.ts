import { z } from "zod";
import type { AlertRowDTO } from "@server/campaigns/campaigns.types";
import { NOTICE_KIND, parcelNoticeData, type NoticeKind } from "./notice.types";

/** What a module can tell a shop (notifications-core Q2). A module names the kind; the hub picks the channel (R1). */
export const NOTIFICATION_KIND = {
  CONVERSATION_WAITING: "conversation-waiting",
  POST_FAILED: "post-failed",
  CONNECTION_NEEDS_YOU: "connection-needs-you",
  POST_HELD: "post-held",
  POST_DUE: "post-due",
  /** WhatsApp held at the shop's monthly spending limit: once an IST month (whatsapp-sending D4, hub-marketing Q5). */
  SPENDING_LIMIT: "spending-limit",
} as const;
export type NotificationKind = (typeof NOTIFICATION_KIND)[keyof typeof NOTIFICATION_KIND];

/**
 * What checkout tells a buyer about their order (order-updates D1, Q4). The receipt is email whatever happens (R4);
 * confirmed is one per shop, the update that shop may send on WhatsApp. Shipped and delivered are the parcel
 * notices that already tell the buyer, `booked_buyer` and `delivered` (Q6).
 */
export const ORDER_EVENT_KIND = {
  RECEIPT: "order-receipt",
  CONFIRMED: "order-confirmed",
} as const;
export type OrderEventKind = (typeof ORDER_EVENT_KIND)[keyof typeof ORDER_EVENT_KIND];
export const isOrderEventKind = (kind: string): kind is OrderEventKind => (Object.values(ORDER_EVENT_KIND) as string[]).includes(kind);

/**
 * The updates a shop may send a buyer on WhatsApp (order-updates R2, Q6, Q13): confirmed, and the parcel notices that
 * are shipped, delivered, cancelled and refund started. Every other buyer notice stays on email.
 */
const ORDER_UPDATE_KINDS: readonly string[] = [
  ORDER_EVENT_KIND.CONFIRMED,
  NOTICE_KIND.BOOKED_BUYER,
  NOTICE_KIND.DELIVERED,
  NOTICE_KIND.CANCELLED_BUYER,
  NOTICE_KIND.REFUND_STARTED_BUYER,
];
export const isOrderUpdateKind = (kind: string): boolean => ORDER_UPDATE_KINDS.includes(kind);

/** How long an order update on WhatsApp has to be delivered before email follows (order-updates R3, D3). */
export const ORDER_UPDATE_FALLBACK_SECONDS = 15 * 60;

/**
 * What a shop tells a buyer to sell (hub-marketing D1). The recipient is the shop's audience contact; the hub
 * tries WhatsApp, then email, inside the shop's how-often rule. The four demand alerts (demand-alerts R2–R5).
 */
export const MARKETING_KIND = {
  PRICE_DROPPED: "price-dropped",
  BACK_IN_STOCK: "back-in-stock",
  CART_LEFT: "cart-left",
  AUCTION_OUTBID: "auction-outbid",
  AUCTION_ENDING_SOON: "auction-ending-soon",
} as const;
export type MarketingKind = (typeof MARKETING_KIND)[keyof typeof MARKETING_KIND];
export const isMarketingKind = (kind: string): kind is MarketingKind => (Object.values(MARKETING_KIND) as string[]).includes(kind);

/**
 * Why a marketing delivery did not go (hub-marketing D4, R5): reports group on these. The hub's own words, so a
 * report reads one set whichever channel skipped; campaigns' reasons map onto them once, in `marketing-plugs.ts`.
 */
export const MARKETING_SKIP = {
  /** Past the shop's how-often rule; counted nothing (D2). */
  OVER_LIMIT: "OVER_LIMIT",
  NOT_OPTED_IN: "NOT_OPTED_IN",
  STOPPED: "STOPPED",
  NO_CHANNEL: "NO_CHANNEL",
  /** WhatsApp is held at the shop's spending limit, so the message falls to email (D1). */
  SPEND_LIMIT: "SPEND_LIMIT",
  /** WhatsApp is held until the shop answers the spending-limit step. */
  SPEND_LIMIT_NOT_SET: "SPEND_LIMIT_NOT_SET",
  /** The kind's owner has nothing to say any more, or no words for this kind. */
  NO_MESSAGE: "NO_MESSAGE",
  NOT_SHOP_CONTACT: "NOT_SHOP_CONTACT",
  /** demand-alerts R7: the fact an alert told of is no longer true at send. */
  PRICE_ROSE_BACK: "PRICE_ROSE_BACK",
  SOLD_OUT: "SOLD_OUT",
  ORDERED: "ORDERED",
  AUCTION_CLOSED: "AUCTION_CLOSED",
} as const;
export type MarketingSkip = (typeof MARKETING_SKIP)[keyof typeof MARKETING_SKIP];

/**
 * Who hears an event. Every member of the shop is resolved by the hub; any other audience names its one
 * recipient, as a parcel notice does: the shop's own inbox, the staff inbox, or the buyer's address (Q15).
 */
export const NOTIFICATION_AUDIENCE = {
  SHOP_MEMBERS: "SHOP_MEMBERS",
  BUYER: "BUYER",
  SHOP_INBOX: "SHOP_INBOX",
  STAFF_INBOX: "STAFF_INBOX",
} as const;
export type NotificationAudience = (typeof NOTIFICATION_AUDIENCE)[keyof typeof NOTIFICATION_AUDIENCE];

export const DELIVERY_CHANNEL = { EMAIL: "email", BADGE: "badge", WHATSAPP: "whatsapp" } as const;
export type DeliveryChannel = (typeof DELIVERY_CHANNEL)[keyof typeof DELIVERY_CHANNEL];

export const DELIVERY_TIMING = { AT_ONCE: "AT_ONCE", DIGEST: "DIGEST", BADGE: "BADGE" } as const;
export type DeliveryTiming = (typeof DELIVERY_TIMING)[keyof typeof DELIVERY_TIMING];

export const DELIVERY_STATE = {
  PENDING: "PENDING",
  SENT: "SENT",
  FAILED: "FAILED",
  SKIPPED: "SKIPPED",
  SUPERSEDED: "SUPERSEDED",
} as const;
export type DeliveryState = (typeof DELIVERY_STATE)[keyof typeof DELIVERY_STATE];

/** Ids and keys only: a value with a space or past 64 characters is a message body, which Q7 never stores. */
const factValue = z.string().regex(/^[A-Za-z0-9_:.-]{1,64}$/);
export const eventFacts = z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,31}$/), factValue);
export type EventFacts = z.infer<typeof eventFacts>;

/** Every kind the hub carries: the shop's alerts, the parcel notices moved onto it (D6), and the buyer's order events. */
export type HubKind = NotificationKind | NoticeKind | OrderEventKind | MarketingKind;
const HUB_KINDS = [
  ...Object.values(NOTIFICATION_KIND),
  ...Object.values(NOTICE_KIND),
  ...Object.values(ORDER_EVENT_KIND),
  ...Object.values(MARKETING_KIND),
] as [
  HubKind,
  ...HubKind[],
];

export const isParcelKind = (kind: string): kind is NoticeKind => (Object.values(NOTICE_KIND) as string[]).includes(kind);

/** What an event carries, by kind: ids for the hub's own kinds; a parcel notice's snapshot as `Notice` held it (Q15). */
export const factsOf = (kind: string) => (isParcelKind(kind) ? parcelNoticeData : eventFacts);

const ALERT_AUDIENCES: readonly NotificationAudience[] = [NOTIFICATION_AUDIENCE.SHOP_MEMBERS, NOTIFICATION_AUDIENCE.BUYER];
const audiencesOf = (kind: HubKind): readonly NotificationAudience[] =>
  isOrderEventKind(kind) || isMarketingKind(kind) ? [NOTIFICATION_AUDIENCE.BUYER] : ALERT_AUDIENCES;

/** What `notificationsService.emit` accepts (ADR-0069 D1). Only a SHOP_MEMBERS event leaves its recipient to the hub. */
export const emitInput = z
  .object({
    kind: z.enum(HUB_KINDS),
    orgId: z.string().min(1),
    audience: z.enum(Object.values(NOTIFICATION_AUDIENCE) as [NotificationAudience, ...NotificationAudience[]]),
    recipientRef: z.string().min(1).optional(),
    facts: z.record(z.string(), z.unknown()),
    /** Unique per real-world happening: the same key twice is one event (R2). */
    eventKey: z.string().min(1).max(200),
    /** The parcel a parcel notice is about (D6). */
    shipmentId: z.string().min(1).optional(),
  })
  .refine((e) => (e.audience !== NOTIFICATION_AUDIENCE.SHOP_MEMBERS) === Boolean(e.recipientRef), {
    message: "an event for one recipient names it; a shop event is for every member and names none",
  })
  // A parcel notice's recipient is an address, a shop alert's a user: each kind keeps to the audiences that fit (Q15).
  .refine((e) => (isParcelKind(e.kind) ? e.audience !== NOTIFICATION_AUDIENCE.SHOP_MEMBERS : audiencesOf(e.kind).includes(e.audience)), {
    message: "this audience does not fit this kind",
  })
  .transform((e, ctx) => {
    const facts = factsOf(e.kind).safeParse(e.facts);
    if (facts.success) return { ...e, facts: facts.data };
    ctx.addIssue({ code: "custom", path: ["facts"], message: `facts do not fit ${e.kind}` });
    return z.NEVER;
  });
export type EmitInput = z.input<typeof emitInput>;

/** One open badge item, newest first, for the Needs you sheet. */
export interface BadgeItem {
  deliveryId: string;
  eventKey: string;
  kind: NotificationKind;
  facts: EventFacts;
  at: Date;
}

/** A kind's answer to "does this still need the shop?", one batched call per kind (D3). */
export type StillOpen = (facts: EventFacts[]) => Promise<boolean[]>;

/** One row of the Needs you sheet (ux.md): a single item, or a kind grouped with its count once it piles up. */
export interface NeedsYouRow {
  key: string;
  kind: NotificationKind;
  title: string;
  /** Our own screen that fixes it; never a dead link (ux: Stale). */
  href: string;
  /** ISO time of the newest item in the row. */
  at: string;
  count: number;
}

/** The bell's answer: the rows, and the count the badge now shows. */
export interface NeedsYouDTO {
  rows: NeedsYouRow[];
  count: number;
}

/** A member's switches for one shop (D4). */
export interface NotificationPrefsDTO {
  morningEmail: boolean;
}

/** What holds every alert's WhatsApp, said once above the rows (demand-alerts ux.md state matrix). */
export const ALERTS_STATE = { READY: "READY", NOT_CONNECTED: "NOT_CONNECTED", AT_LIMIT: "AT_LIMIT" } as const;
export type AlertsState = (typeof ALERTS_STATE)[keyof typeof ALERTS_STATE];

/** One "Alerts to buyers" row: its switch, what it did in 30 days, and what it would cost a month (D4, Q19, Q21). */
export interface AlertRowViewDTO extends AlertRowDTO {
  /** Paid orders matched to its alerts in the last 30 days (Q20). */
  orders30: number;
  /** The shop's opted-in contacts its rule reaches now: "for your <n> wishlisters". */
  audience: number;
  /** About a month of it on WhatsApp, in paise rounded up to a whole rupee, never below the charge (D4, Q21). */
  estimatePaise: number;
}

export interface AlertsCardDTO {
  state: AlertsState;
  rows: AlertRowViewDTO[];
}

/** How one alert to one buyer ended, as the activity sheet shows it (ux.md "Alert activity"). */
export const ALERT_OUTCOME = { SENT: "SENT", SKIPPED: "SKIPPED", FAILED: "FAILED", WAITING: "WAITING" } as const;
export type AlertOutcome = (typeof ALERT_OUTCOME)[keyof typeof ALERT_OUTCOME];

export interface AlertActivityItemDTO {
  id: string;
  /** ISO time it was written. */
  at: string;
  /** The product it was about; null for a cart. */
  product: string | null;
  outcome: AlertOutcome;
  /** `MARKETING_SKIP` when skipped. */
  reason: MarketingSkip | null;
  /** The codes of the orders matched to it (Q20). */
  orders: string[];
}
