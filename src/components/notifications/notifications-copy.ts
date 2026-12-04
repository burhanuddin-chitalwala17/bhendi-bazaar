import { formatCount, formatCurrency } from "@/lib/format";
import { BUYER_ALERT, type BuyerAlert } from "@server/campaigns/campaigns.types";
import type { MarketingSkip } from "@server/notifications/notification.types";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** Who each alert is for, as the estimate names them (ux.md copy deck; "shoppers with a cart" is Q22's). */
const ALERT_AUDIENCE: Record<BuyerAlert, (n: number) => string> = {
  [BUYER_ALERT.PRICE_DROP]: (n) => plural(n, "wishlister", "wishlisters"),
  [BUYER_ALERT.BACK_IN_STOCK]: (n) => plural(n, "wishlister", "wishlisters"),
  [BUYER_ALERT.CART_LEFT]: (n) => plural(n, "shopper with a cart", "shoppers with a cart"),
  [BUYER_ALERT.AUCTIONS]: (n) => plural(n, "bidder", "bidders"),
};
/** The bell and Notifications settings, as signed off in notifications-core ux.md (ADR-0067). */
export const NOTIFICATIONS_UI_COPY = {
  bell: {
    title: "Needs you",
    label: (n: number) => (n > 0 ? `Needs you: ${n}` : "Needs you"),
    close: "Close",
    empty: "Nothing needs you right now.",
    failed: "Could not load what needs you. Try again.",
  },
  settings: {
    title: "Notifications",
    help: "How this shop tells you what needs you.",
    link: "Notifications",
    morningEmail: "Morning email · 9 am",
    statusNote: "Status alerts still come by email, since they can't wait.",
    on: "Morning email on.",
    off: "Morning email off.",
  },
  /** demand-alerts ux.md copy deck. */
  alerts: {
    title: "Alerts to buyers",
    rows: { priceDrop: "Price drop", backInStock: "Back in stock", cartLeft: "Left in cart", auctions: "Auctions" } as Record<BuyerAlert, string>,
    off: "Off",
    /** "Off · about ₹40 a month for your 46 wishlisters"; the server rounds it up to the rupee. */
    estimate: (paise: number, n: number, alert: BuyerAlert) =>
      `Off · about ${formatCurrency(paise)} a month for your ${formatCount(n)} ${ALERT_AUDIENCE[alert](n)}`,
    noOneOptedIn: "Off · ₹0 · no opted-in buyers yet",
    growList: "Grow your list",
    on: (sent: number, orders: number) => `On · last 30 days: ${formatCount(sent)} sent · ${formatCount(orders)} ${plural(orders, "order", "orders")}`,
    notConnected: "These go by email until you connect WhatsApp.",
    connect: "Connect WhatsApp",
    atLimit: "WhatsApp alerts paused this month; email continues.",
    raiseLimit: "Raise limit",
    open: (row: string) => `${row} activity`,
    activity: {
      close: "Close",
      loading: "Loading…",
      failed: "Could not load this alert's activity. Try again.",
      empty: "No alerts sent yet.",
      cart: "A cart",
      line: (when: string, outcome: string) => `${when} · ${outcome}`,
      sent: "Sent",
      waiting: "Sending",
      failedOne: "Couldn't send",
      skipped: (why: string) => `Skipped · ${why}`,
      orders: (codes: string[]) => `${codes.length} ${plural(codes.length, "order", "orders")}: ${codes.join(", ")}`,
    },
    /** ux.md's skip reasons; the rest in the same voice (Q22). */
    skip: {
      PRICE_ROSE_BACK: "price rose back",
      SOLD_OUT: "sold out again",
      ORDERED: "already ordered",
      AUCTION_CLOSED: "auction closed",
      OVER_LIMIT: "over the how-often limit",
      NOT_OPTED_IN: "not opted in",
      STOPPED: "they asked for no more",
      NO_CHANNEL: "no way to reach them",
      SPEND_LIMIT: "WhatsApp spending limit reached",
      SPEND_LIMIT_NOT_SET: "WhatsApp spending limit not set",
      NO_MESSAGE: "nothing left to say",
      NOT_SHOP_CONTACT: "no longer your contact",
    } satisfies Record<MarketingSkip, string>,
    skipOther: "not sent",
    turnedOn: (row: string) => `${row} alerts are on.`,
    turnedOff: (row: string) => `${row} alerts are off.`,
  },
  /** order-updates ux.md copy deck. */
  orderUpdates: {
    title: "Order updates on WhatsApp",
    body: (price: string) => `Buyers who agreed to WhatsApp get confirmed, shipped, delivered, cancelled and refunded there. About ₹${price} a message, billed by Meta. Everyone else gets email, as now.`,
    notConnected: "Connect WhatsApp to send order updates there.",
    connect: "Connect WhatsApp",
    turnOn: "Turn on",
    turningOn: "Turning on…",
    turnOff: "Turn off",
    turningOff: "Turning off…",
    on: "Order updates on WhatsApp are on.",
    off: "Order updates on WhatsApp are off.",
    thisMonth: (sent: string, cost: string) => `This month · ${sent} sent · ₹${cost}`,
    inReview: "Your order update template is in review with WhatsApp. Updates go by email until it's approved.",
    atLimit: "Paused · monthly limit reached. Updates go by email.",
    raiseLimit: "Raise limit",
    failed: "Couldn't save. Try again.",
    tryAgain: "Try again",
  },
} as const;
