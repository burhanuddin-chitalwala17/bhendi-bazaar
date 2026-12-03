import type { MessageCategory } from "./campaigns.types";

/** A campaign's life (whatsapp-campaigns D1, Q13). Editable in DRAFT and SCHEDULED; an edit returns it to DRAFT. */
export const CAMPAIGN_STATE = {
  DRAFT: "DRAFT",
  SCHEDULED: "SCHEDULED",
  SENDING: "SENDING",
  STOPPED: "STOPPED",
  DONE: "DONE",
  LATE: "LATE",
  CANCELLED: "CANCELLED",
} as const;
export type CampaignState = (typeof CAMPAIGN_STATE)[keyof typeof CAMPAIGN_STATE];

export const EDITABLE_STATES: readonly CampaignState[] = [CAMPAIGN_STATE.DRAFT, CAMPAIGN_STATE.SCHEDULED];

/** One confirmed person's progress through the run (D1, D4); NOT_SENT is stopped before sending, never charged. */
export const RECIPIENT_STATE = {
  PENDING: "PENDING",
  SENT: "SENT",
  SKIPPED: "SKIPPED",
  FAILED: "FAILED",
  NOT_SENT: "NOT_SENT",
} as const;
export type RecipientState = (typeof RECIPIENT_STATE)[keyof typeof RECIPIENT_STATE];

/** Why a confirmed person was not sent to (D4, A3); never charged. */
export const NOT_SENT_REASON = {
  STOPPED: "STOPPED",
  CANCELLED: "CANCELLED",
  /** As many as the shop confirmed were sent before them (Q3). */
  CONFIRMED_REACHED: "CONFIRMED_REACHED",
} as const;
export type NotSentReason = (typeof NOT_SENT_REASON)[keyof typeof NOT_SENT_REASON];

export const RECIPIENT_FAIL_REASON = {
  /** The contact is no longer the shop's. */
  NOT_A_CONTACT: "NOT_A_CONTACT",
} as const;

/** A campaign due this long ago waits for the shop instead of going (Q13). */
export const LATE_AFTER_MS = 6 * 3_600_000;

/** A multi-product message carries at most this many (R1, Q1). */
export const MAX_CAMPAIGN_PRODUCTS = 30;
/** One snapshot statement's ceiling (D3). */
export const MAX_RECIPIENTS = 100_000;

/** What the shop writes into a draft; every field optional so a half-made one saves (ux.md: Partial). */
export interface CampaignDraftInput {
  name: string;
  templateId: string | null;
  /** Blank name (lower case, Meta's) → the shop's words. Customer and shop names are filled at send. */
  values: Record<string, string>;
  productIds: string[];
  listId: string | null;
  scheduledAt: Date | null;
}

export interface CampaignDTO {
  id: string;
  name: string;
  templateId: string | null;
  values: Record<string, string>;
  productIds: string[];
  listId: string | null;
  state: CampaignState;
  scheduledAt: string | null;
  confirmedCount: number | null;
  estimatePaise: number | null;
  version: number;
  createdById: string;
  scheduledById: string | null;
  startedById: string | null;
  stoppedById: string | null;
  createdAt: string;
}

/** The review sheet (R2, Q3, ux.md journey 1, 4): who gets it, who is skipped and why, and the money. */
export interface CampaignReviewDTO {
  /** Everyone the list names, opted in or not. */
  listSize: number;
  willGet: number;
  skipped: { notOptedIn: number; stopped: number; howOften: number };
  category: MessageCategory;
  pricePaise: number;
  estimatePaise: number;
  month: { spentPaise: number; reservedPaise: number; limitPaise: number | null; limitSet: boolean };
  /** By how much the estimate passes the month's limit, and how many would be held; zero when within it. */
  overLimitPaise: number;
  wouldHold: number;
  connected: boolean;
}

/** What the shop confirms: the version it reviewed and the count on the button it tapped (Q3). */
export interface CampaignConfirmInput {
  version: number;
  count: number;
}

export const CAMPAIGN_COPY = {
  notFound: "Campaign not found",
  nameRequired: "Name the campaign.",
  pickTemplate: "Pick a message.",
  templateNotApproved: "That message isn't approved by WhatsApp yet.",
  blankUnfilled: "Fill in this blank.",
  pickList: "Pick who gets it.",
  tooManyProducts: "Add at most 30 products.",
  productNotFound: "That product isn't in your shop.",
  pastTime: "Pick a time that hasn't passed.",
  noTime: "Pick when it goes.",
  notConnected: "Connect WhatsApp to send campaigns.",
  limitNotSet: "Set a monthly limit before your first campaign.",
  noOne: "No one on this list can get it right now.",
  changed: "Someone changed this campaign. Review it again.",
  countChanged: "More people qualify than you reviewed. Review it again.",
  notEditable: "This campaign has started and can't be changed.",
  tooMany: "A campaign can go to at most 100,000 people.",
  notSending: "This campaign isn't sending.",
  notCancellable: "This campaign has started. Stop it instead.",
  notLate: "This campaign isn't waiting to be sent.",
  /** A customer with no name on file is greeted so: "Hi there!" (whatsapp-campaigns Q21). */
  customerNameFallback: "there",
} as const;
