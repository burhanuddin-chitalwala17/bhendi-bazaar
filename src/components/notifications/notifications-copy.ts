import type { BuyerAlert } from "@server/campaigns/campaigns.types";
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
    on: (sent: string) => `On · last 30 days: ${sent} sent`,
    turnedOn: (row: string) => `${row} alerts are on.`,
    turnedOff: (row: string) => `${row} alerts are off.`,
  },
  /** order-updates ux.md copy deck. */
  orderUpdates: {
    title: "Order updates on WhatsApp",
    body: (price: string) => `Buyers who agreed to WhatsApp get confirmed, shipped and delivered there. About ₹${price} a message, billed by Meta. Everyone else gets email, as now.`,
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
