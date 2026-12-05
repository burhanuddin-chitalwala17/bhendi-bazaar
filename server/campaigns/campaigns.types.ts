import type { Prisma } from "@prisma/client";

/** The WhatsApp send port, messaging settings and spend (social-selling/whatsapp-sending D1, D4, D6). */

export const SEND_PURPOSE = {
  MARKETING: "MARKETING",
  /** An order update: skips the how-often rule, never consent or spend (R1, parent Q40). */
  UTILITY: "UTILITY",
  /**
   * A shop's one first offer to a Not yet contact (audience Q33): admitted on its once-ever claim in place of
   * consent, and otherwise marketing (how-often, a touch, spend at the template's category).
   */
  FIRST_OFFER: "FIRST_OFFER",
} as const;
export type SendPurpose = (typeof SEND_PURPOSE)[keyof typeof SEND_PURPOSE];

/** A-D8's state machine, plus Meta's delivery statuses (D2) and the port's own SKIPPED. */
export const WA_SEND_STATE = {
  HELD: "HELD",
  QUEUED: "QUEUED",
  CLAIMED: "CLAIMED",
  SENT: "SENT",
  DELIVERED: "DELIVERED",
  READ: "READ",
  FAILED: "FAILED",
  UNCERTAIN: "UNCERTAIN",
  SKIPPED: "SKIPPED",
} as const;
export type WaSendState = (typeof WA_SEND_STATE)[keyof typeof WA_SEND_STATE];

/** Where an order update's send came from (order-updates D2): the card counts sends whose `sourceRef` starts so. */
export const ORDER_UPDATE_SOURCE = "order-update:";

/** The starter an order update goes in (order-updates R2, whatsapp-sending Q26). */
export const ORDER_UPDATE_TEMPLATE = "bb_order_update";

/** The events an order update tells, each with its own starter (order-updates Q12); the generic one stands in until it is approved. */
export const ORDER_UPDATE_EVENT = {
  CONFIRMED: "CONFIRMED",
  SHIPPED: "SHIPPED",
  DELIVERED: "DELIVERED",
  CANCELLED: "CANCELLED",
  REFUNDED: "REFUNDED",
} as const;
export type OrderUpdateEvent = (typeof ORDER_UPDATE_EVENT)[keyof typeof ORDER_UPDATE_EVENT];

/** Blanks only our order-update starters hold, filled by the hub; never offered to a shop's own template (Q5). */
export const ORDER_BLANK = { ORDER_CODE: "ORDER_CODE", TRACKING_LINK: "TRACKING_LINK" } as const;

/** The starter a first offer goes in (audience D5): its two quick replies are Yes and Stop, in that order. */
export const FIRST_OFFER_TEMPLATE = "bb_first_offer";

/** This IST month's order updates on WhatsApp (order-updates R1): sends Meta took, and what Meta has charged so far. */
export interface OrderUpdateMonthDTO {
  sent: number;
  costPaise: number;
}

/** The Order updates card's states (order-updates ux.md state matrix); the switch is shown once WhatsApp is connected. */
export const ORDER_UPDATES_STATE = {
  NOT_CONNECTED: "NOT_CONNECTED",
  OFF: "OFF",
  IN_REVIEW: "IN_REVIEW",
  AT_LIMIT: "AT_LIMIT",
  ON: "ON",
} as const;
export type OrderUpdatesState = (typeof ORDER_UPDATES_STATE)[keyof typeof ORDER_UPDATES_STATE];

/** What the Order updates card shows (order-updates R1, Q5). */
export interface OrderUpdatesCardDTO extends OrderUpdateMonthDTO {
  state: OrderUpdatesState;
  /** What one update costs, paise, as the rate table has it. */
  pricePaise: number;
}

export const SKIP_REASON = {
  NOT_OPTED_IN: "NOT_OPTED_IN",
  STOPPED: "STOPPED",
  NO_CHANNEL: "NO_CHANNEL",
  /** Past the shop's how-often rule: skipped and counted, never queued (parent Q40). */
  HOW_OFTEN: "HOW_OFTEN",
  /** The shop has no approved template of that name in the buyer's language or English (Q7, Q27). */
  NO_TEMPLATE: "NO_TEMPLATE",
  /** Held at the spending limit, then withdrawn because the message went by email instead (hub-marketing D1, Q3). */
  FELL_TO_EMAIL: "FELL_TO_EMAIL",
  /** A first offer to someone who already had theirs, or has answered the shop on WhatsApp (audience Q33). */
  ALREADY_OFFERED: "ALREADY_OFFERED",
  /** None of the message's products is in the shop's WhatsApp catalogue now (whatsapp-sending Q32). */
  NO_PRODUCTS: "NO_PRODUCTS",
} as const;
export type SkipReason = (typeof SKIP_REASON)[keyof typeof SKIP_REASON];
export const isSkipReason = (v: string | null): v is SkipReason => Object.values(SKIP_REASON).some((r) => r === v);

export const HELD_REASON = {
  /** This month's spend would cross the shop's limit (Q11). */
  LIMIT: "LIMIT",
  /** The shop has not answered the limit step yet; it is asked before its first paid send (R2). */
  LIMIT_NOT_SET: "LIMIT_NOT_SET",
} as const;
export type HeldReason = (typeof HELD_REASON)[keyof typeof HELD_REASON];
export const isHeldReason = (v: string | null): v is HeldReason => Object.values(HELD_REASON).some((r) => r === v);

/** Why a queued send did not reach the buyer (D2): Meta's codes, in our words. */
export const WA_FAIL_REASON = {
  /** The number is not on WhatsApp. */
  NOT_ON_WHATSAPP: "NOT_ON_WHATSAPP",
  /** Meta chose not to deliver it (the buyer's marketing limit, or they stopped marketing from the business). */
  NOT_DELIVERED: "NOT_DELIVERED",
  /** Meta's send limits held it past every retry. */
  LIMIT: "LIMIT",
  /** The contact has no number and no WhatsApp id. */
  NO_NUMBER: "NO_NUMBER",
  /** The shop's WhatsApp is not connected. */
  NOT_CONNECTED: "NOT_CONNECTED",
  /** Meta refused it for any other reason. */
  REFUSED: "REFUSED",
  /** Every product it named left the shop's WhatsApp catalogue before it went; Meta was never asked (Q32). */
  NO_PRODUCTS: "NO_PRODUCTS",
} as const;
export type WaFailReason = (typeof WA_FAIL_REASON)[keyof typeof WA_FAIL_REASON];

export const SEND_OUTCOME = {
  SENT_QUEUED: "SENT_QUEUED",
  SKIPPED: "SKIPPED",
  HELD: "HELD",
} as const;

export const TEMPLATE_LANGUAGE = {
  EN: "EN",
  HI: "HI",
} as const;
export type TemplateLanguage = (typeof TEMPLATE_LANGUAGE)[keyof typeof TEMPLATE_LANGUAGE];

/** Meta's pricing categories; the rate table is keyed by these (D3). */
export const MESSAGE_CATEGORY = {
  MARKETING: "MARKETING",
  UTILITY: "UTILITY",
} as const;
export type MessageCategory = (typeof MESSAGE_CATEGORY)[keyof typeof MESSAGE_CATEGORY];

/** A template's state in ux.md's words (Q7). SUBMITTING: ours, not yet answered by Meta. */
export const TEMPLATE_STATUS = {
  SUBMITTING: "SUBMITTING",
  IN_REVIEW: "IN_REVIEW",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  PAUSED: "PAUSED",
  DISABLED: "DISABLED",
} as const;
export type TemplateStatus = (typeof TEMPLATE_STATUS)[keyof typeof TEMPLATE_STATUS];

/** The closed list of blanks a template may hold (Q5); each is Meta's named parameter in lower case (Q22). */
export const TEMPLATE_BLANK = {
  CUSTOMER_NAME: "CUSTOMER_NAME",
  SHOP_NAME: "SHOP_NAME",
  PRODUCT: "PRODUCT",
  PRICE: "PRICE",
  PRODUCT_LINK: "PRODUCT_LINK",
} as const;
export type TemplateBlank = (typeof TEMPLATE_BLANK)[keyof typeof TEMPLATE_BLANK];

/** Our starter set (R5, parent Q37). */
export const STARTER_KEY = {
  NEW_ARRIVALS: "new_arrivals",
  OFFER: "offer",
  BACK_IN_STOCK: "back_in_stock",
  ORDER_UPDATE: "order_update",
  ABANDONED_CART: "abandoned_cart",
  AUCTION: "auction",
  FIRST_OFFER: "first_offer",
  /** A multi-product message: its one button opens the products the send names (whatsapp-sending Q32). */
  PRODUCTS: "products",
  ORDER_CONFIRMED: "order_confirmed",
  ORDER_SHIPPED: "order_shipped",
  ORDER_DELIVERED: "order_delivered",
  ORDER_CANCELLED: "order_cancelled",
  ORDER_REFUNDED: "order_refunded",
} as const;

/** Each order update's own starter, by Meta's name (order-updates Q12). */
export const ORDER_UPDATE_TEMPLATES: Record<OrderUpdateEvent, string> = {
  CONFIRMED: `bb_${STARTER_KEY.ORDER_CONFIRMED}`,
  SHIPPED: `bb_${STARTER_KEY.ORDER_SHIPPED}`,
  DELIVERED: `bb_${STARTER_KEY.ORDER_DELIVERED}`,
  CANCELLED: `bb_${STARTER_KEY.ORDER_CANCELLED}`,
  REFUNDED: `bb_${STARTER_KEY.ORDER_REFUNDED}`,
};
export type StarterKey = (typeof STARTER_KEY)[keyof typeof STARTER_KEY];

/** A button a shop may put on its own template (Q5). */
export type OwnTemplateButton = { kind: "QUICK_REPLY"; text: string } | { kind: "URL"; text: string; url: string };
/** PRODUCTS is Meta's multi-product button, on our `bb_products` starter only (Q32). */
export type TemplateButton = OwnTemplateButton | { kind: "PRODUCTS"; text: string };

/** A multi-product message carries at most this many (Meta's MPM limit, whatsapp-campaigns Q1). */
export const MAX_MESSAGE_PRODUCTS = 30;

/** A template in our words. Blanks are written `{{CUSTOMER_NAME}}` in the body. */
export interface TemplateContent {
  header: string | null;
  body: string;
  /** Marketing templates always end with the STOP line, set by us, never the shop (Q5). */
  footer: string | null;
  buttons: TemplateButton[];
}

/** One template as the Messaging page lists it (R6): Meta's verdict and the price of a send. */
export interface TemplateDTO {
  id: string;
  name: string;
  language: TemplateLanguage;
  category: MessageCategory;
  status: TemplateStatus;
  rejectionReason: string | null;
  pricePaise: number;
  starterKey: StarterKey | null;
  content: TemplateContent;
  archived: boolean;
}

/**
 * A template a member can send from a WhatsApp thread (inbox-whatsapp D3): its price, and its words with
 * the blanks filled as the buyer will read them. `values` go to `deliverByWhatsApp` unchanged.
 */
export interface ChatTemplateDTO {
  id: string;
  name: string;
  language: TemplateLanguage;
  category: MessageCategory;
  pricePaise: number;
  preview: string;
  values: Record<string, string>;
}

/** A shop's own template, as the editor submits it (Q5). */
export interface NewTemplateInput {
  /** The shop's name for it; made into Meta's name. */
  title: string;
  language: TemplateLanguage;
  category: MessageCategory;
  header: string | null;
  body: string;
  buttons: OwnTemplateButton[];
}

/** A channel a marketing touch went out on; the how-often rule counts both (parent Q40). */
export const TOUCH_CHANNEL = {
  WHATSAPP: "WHATSAPP",
  EMAIL: "EMAIL",
} as const;
export type TouchChannel = (typeof TOUCH_CHANNEL)[keyof typeof TOUCH_CHANNEL];

export interface DeliverByWhatsAppInput {
  orgId: string;
  contactId: string;
  /** The shop's template by name and language; U3 resolves it to the approved row. */
  template: { name: string; language: TemplateLanguage };
  /** Values for the template's typed blanks. */
  values: Prisma.InputJsonObject;
  purpose: SendPurpose;
  /** Where the send came from: a campaign, an alert, an order (who did what, parent Q8). */
  sourceRef: string;
  /** The caller's key: a repeat answers the first call's outcome and writes nothing. */
  idempotencyKey: string;
  /** Payloads for the template's quick-reply buttons, in order; each comes back on the tap (audience Q33). */
  quickReplies?: string[];
  /**
   * Our product ids for a template with a products button, at most 30, in order (Q32). Those not in the shop's
   * WhatsApp catalogue when it goes are left out; none left is skipped `NO_PRODUCTS`.
   */
  productIds?: string[];
}

export type DeliverAnswer =
  | { outcome: typeof SEND_OUTCOME.SENT_QUEUED; sendId: string; estimatePaise: number }
  | { outcome: typeof SEND_OUTCOME.SKIPPED; sendId: string; reason: SkipReason }
  /** `tellShop` is true on the first hold at the limit in an IST month (D4: told once). */
  | { outcome: typeof SEND_OUTCOME.HELD; sendId: string; reason: HeldReason; tellShop: boolean };

/** Whether one more marketing email may go to this buyer, and where (hub-marketing D2). */
export type EmailAdmission = { admitted: true; to: string } | { admitted: false; reason: SkipReason };

/** Marketing touches a buyer had from a shop, across channels, in the IST day and week (Q12). */
export interface TouchCounts {
  today: number;
  week: number;
}

/** What Send held did: rows queued, skipped on a re-check, and still held at the limit (D4). */
export interface SendHeldResult {
  queued: number;
  skipped: number;
  stillHeld: number;
}

export const WEEKDAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** "HH:MM" in IST; a closed day is null. */
export interface DayHours {
  open: string;
  close: string;
}
export type ShopHours = Record<Weekday, DayHours | null>;

/** The four "Alerts to buyers" switches (demand-alerts D4); Auctions covers outbid and ending soon. */
export const BUYER_ALERT = { PRICE_DROP: "priceDrop", BACK_IN_STOCK: "backInStock", CART_LEFT: "cartLeft", AUCTIONS: "auctions" } as const;
export type BuyerAlert = (typeof BUYER_ALERT)[keyof typeof BUYER_ALERT];
export type AlertSwitches = Record<BuyerAlert, boolean>;

/** One "Alerts to buyers" row (demand-alerts ux.md): its switch and what it sent in the last 30 days. */
export interface AlertRowDTO {
  alert: BuyerAlert;
  on: boolean;
  sent30: number;
}

/** Advanced, each with its default (R8, parent Q112). */
export interface MessagingAdvanced {
  howOftenDay: number;
  howOftenWeek: number;
  greetingDelaySeconds: number;
  botPauseHours: number;
  alertsPerProductPerDay: number;
}

export interface MessagingSettingsDTO extends MessagingAdvanced {
  /** null with `limitSet` true is "No limit"; with `limitSet` false the shop has not answered (R2). */
  limitPaise: number | null;
  limitSet: boolean;
  hours: ShopHours;
  /** order-updates R1: off until the shop turns it on. */
  orderUpdatesOnWhatsApp: boolean;
  /** demand-alerts R1: each off until the shop turns it on. */
  alerts: AlertSwitches;
  version: number;
}

/** This IST month's spend against the limit (R8): what is reserved for queued sends counts too. */
export interface MonthSpendDTO {
  month: string;
  spentPaise: number;
  reservedPaise: number;
  limitPaise: number | null;
  heldCount: number;
}

/** The Messaging page's spend card (ux.md state matrix): unanswered, no limit, under, near (80%), at the limit. */
export const SPEND_STATE = {
  FIRST_USE: "FIRST_USE",
  NO_LIMIT: "NO_LIMIT",
  OK: "OK",
  NEAR: "NEAR",
  AT_LIMIT: "AT_LIMIT",
} as const;
export type SpendState = (typeof SPEND_STATE)[keyof typeof SPEND_STATE];

/** Meta's quality rating for the number, in ux.md's words (Q13); unknown shows nothing. */
export const NUMBER_RATING = { HIGH: "HIGH", MEDIUM: "MEDIUM", LOW: "LOW" } as const;
export type NumberRating = (typeof NUMBER_RATING)[keyof typeof NUMBER_RATING];

/** Shop details → Messaging (R8, ux.md "State matrix — Messaging settings"). */
export interface MessagingPageDTO {
  settings: MessagingSettingsDTO;
  spend: MonthSpendDTO;
  spendState: SpendState;
  /** Marketing messages still affordable this month at the rate table's price; null with no limit. */
  marketingLeft: number | null;
  /** Held sends, priced at their estimates: what Send held would reserve. */
  heldPaise: number;
  connected: boolean;
  rating: NumberRating | null;
  approvedTemplates: number;
  defaults: MessagingAdvanced;
}

/** The lowest limit a shop may set (ux.md: Refused). */
export const MIN_LIMIT_PAISE = 10_000;
/** ₹99,99,999: far above any shop's month, and well inside a Postgres `Int`. */
export const MAX_LIMIT_PAISE = 999_999_900;

export const CAMPAIGNS_COPY = {
  limitTooLow: "The lowest limit is ₹100.",
  limitTooHigh: "The highest limit is ₹99,99,999.",
  limitPick: "Pick an amount or No limit.",
  closesBeforeOpening: "Closing time must be after opening time.",
  badTime: "Use a time like 10:00.",
  howOftenRange: "Pick between 1 and 7 a week, and no more a day than a week.",
  advancedRange: "That value is out of range.",
  contactNotFound: "Contact not found",
  templateNotFound: "Template not found",
  templateTooLong: "A message can be at most 1,024 characters.",
  templateBlankAtEdge: "WhatsApp doesn't allow a blank at the start or end",
  templateTooManyBlanks: "Use at most 3 blanks.",
  templateUnknownBlank: "That blank isn't one we can fill.",
  templateTooManyButtons: "Use at most 3 buttons.",
  templateHeader: "A heading can be at most 60 characters, with no blanks.",
  templateButton: "A button's words can be at most 25 characters, and a link must start with https://.",
  templateEmpty: "Write the message first.",
  templateBadTitle: "Give the template a name with letters or numbers.",
  templateExists: "You already have a template with that name in this language.",
  templateNotConnected: "Connect WhatsApp to submit templates.",
  orderUpdatesNotConnected: "Connect WhatsApp to send order updates there.",
  templateRefused: "WhatsApp refused this template. Change it and try again.",
  settingsStale: "These settings changed since you opened them. Reload to see the latest.",
} as const;
