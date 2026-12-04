import type { MessageCategory } from "./campaigns.types";

/** A product a campaign can show: in the shop's WhatsApp catalogue now (whatsapp-campaigns Q23). */
export interface CampaignProductDTO {
  id: string;
  name: string;
  /** False for one the draft holds that has left the catalogue: shown so the shop can take it off. */
  onWhatsApp: boolean;
}

/** How many matches one page of the editor's product search holds. */
export const CAMPAIGN_PRODUCT_PAGE = 30;
/** The last page a search reaches: past 3,000 matches the shop narrows the term instead. */
export const MAX_PRODUCT_SEARCH_PAGE = 100;

/** One page of the editor's product search, by name or SKU, over the live WhatsApp catalogue (whatsapp-campaigns Q24). */
export interface CampaignProductPageDTO {
  products: CampaignProductDTO[];
  total: number;
  nextPage: number | null;
}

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

/** The Campaigns tab's chips (ux.md): a late one waits with the scheduled, a stopped or cancelled one with the sent. */
export const CAMPAIGN_CHIP = { DRAFTS: "drafts", SCHEDULED: "scheduled", SENT: "sent" } as const;
export type CampaignChip = (typeof CAMPAIGN_CHIP)[keyof typeof CAMPAIGN_CHIP];
export const isCampaignChip = (v: string | undefined): v is CampaignChip => Object.values(CAMPAIGN_CHIP).some((c) => c === v);
export const CHIP_STATES: Record<CampaignChip, readonly CampaignState[]> = {
  drafts: [CAMPAIGN_STATE.DRAFT],
  scheduled: [CAMPAIGN_STATE.SCHEDULED, CAMPAIGN_STATE.LATE],
  sent: [CAMPAIGN_STATE.SENDING, CAMPAIGN_STATE.STOPPED, CAMPAIGN_STATE.DONE, CAMPAIGN_STATE.CANCELLED],
};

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
export { MAX_MESSAGE_PRODUCTS as MAX_CAMPAIGN_PRODUCTS } from "./campaigns.types";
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

/** A figure and the reasons behind it (R6, Q14). */
export interface ReasonedCount {
  total: number;
  byReason: Record<string, number>;
}

/** The report (R6, D5, A3, A4): what went, what Meta said of it, what it cost. Button taps wait for the port (Q22). */
export interface CampaignReportDTO {
  confirmed: number;
  /** Handed to WhatsApp, whatever Meta said after. */
  sent: number;
  delivered: number;
  read: number;
  failed: ReasonedCount;
  /** Skipped at send: stopped since, messaged too often since, or held at the limit. */
  skipped: ReasonedCount;
  /** Never sent and never charged: stopped, cancelled, or the confirmed count already reached. */
  notSent: ReasonedCount;
  pending: number;
  /** What Meta has settled so far. */
  costPaise: number;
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
  productsNeeded: "Add at least one product from your WhatsApp catalogue.",
  productsNotOnWhatsApp: "Some products aren't in your WhatsApp catalogue now. Remove them to send.",
  noProductsButton: "This message can't show products. Pick one that can, or remove the products.",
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
