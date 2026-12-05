/** A shop's first offer to its phone and file contacts (audience D5, R8, Q20, Q34). */
export const FIRST_OFFER_STATE = { RUNNING: "RUNNING", DONE: "DONE" } as const;
export type FirstOfferState = (typeof FIRST_OFFER_STATE)[keyof typeof FIRST_OFFER_STATE];

/** How many a shop's first offer sends in an IST day, so WhatsApp keeps the number's quality high (consent-core Q11). */
export const FIRST_OFFER_PER_DAY = 100;

/** Send: the product the offer names and the count the shop saw on the button. */
export interface StartFirstOfferInput {
  productId: string;
  count: number;
}

/** A run's progress: "<sent> of <total> sent · <yes> said yes · <stop> said stop" (ux.md journey 7, A6). */
export interface FirstOfferRunDTO {
  id: string;
  state: FirstOfferState;
  total: number;
  sent: number;
  yes: number;
  stop: number;
  /** Sent and neither yes nor stop. */
  noAnswer: number;
}

/** Why Send cannot go yet; each has its fix on the sheet. */
export const FIRST_OFFER_BLOCK = {
  NOT_CONNECTED: "NOT_CONNECTED",
  LIMIT_NOT_SET: "LIMIT_NOT_SET",
  NO_TEMPLATE: "NO_TEMPLATE",
  NO_PRODUCT: "NO_PRODUCT",
} as const;
export type FirstOfferBlock = (typeof FIRST_OFFER_BLOCK)[keyof typeof FIRST_OFFER_BLOCK];

/** The Grow card's first-offer line and its sheet (ux.md journeys 2, 7, 8): who is left, the latest run, the cost. */
export interface FirstOfferDTO {
  /** Contacts a first offer may go to now. */
  eligible: number;
  /** The latest run, running or done; null before the first. */
  run: FirstOfferRunDTO | null;
  /** Whether the shop's WhatsApp is connected: the store button shows only then (Q26). */
  connected: boolean;
  /** The shop's switch for that button (Q39); it shows while this and `connected` both hold. */
  storeButtonOn: boolean;
  /** What stops Send, first found; null when it may go. */
  blocked: FirstOfferBlock | null;
  /** One message at the starter's category, and `eligible` of them, in paise. */
  pricePaise: number;
  estimatePaise: number;
  /** This IST month's spend and reservations, and the limit (null: no limit). */
  usedPaise: number;
  limitPaise: number | null;
  /** The IST day the last batch goes, "YYYY-MM-DD", at FIRST_OFFER_PER_DAY a day from today. */
  doneBy: string | null;
  /** The shop's products on sale the offer may name, by name; the first is the default. */
  products: { id: string; name: string }[];
  /** The message's words in English, the shop's name filled; `{{PRODUCT}}` is left for the picked product. */
  preview: { body: string; footer: string | null; buttons: string[] } | null;
}

/** The refusals Send answers (409, or 404 for the product). */
export const FIRST_OFFER_COPY = {
  notConnected: "Connect WhatsApp to send a first offer.",
  limitNotSet: "Set a monthly spending limit before your first offer.",
  noTemplate: "Your first-offer message is still with WhatsApp for review.",
  noProduct: "Pick a product on sale.",
  nothingToSend: "Everyone has had their first offer.",
  moreArrived: "More contacts arrived since you looked. Check the cost again.",
  alreadyRunning: "Your first offer is already going out.",
} as const;
