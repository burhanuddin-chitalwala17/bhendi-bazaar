import type { ListingSource } from "./channel-connection.types";

/** What keeps a product off a channel, one group each on the bulk page (bulk-publish R2, D1, D4). */
export const BULK_FIX = {
  NO_PHOTO: "no_photo",
  /** Every photo is AI-made: a channel's main image is a real photograph (improve-with-ai R11). */
  AI_ONLY: "ai_only",
  PHOTO_TOO_SMALL: "photo_too_small",
  NO_DESCRIPTION: "no_description",
  /** A compulsory fact unanswered; one group per fact. */
  MISSING_FACT: "missing_fact",
  /** An answer the channel has no word for yet; the register's to fix, one group per fact. */
  UNMAPPED_VALUE: "unmapped_value",
  /** No category on the channel for the product's type: the admin's to map. */
  NO_CATEGORY: "no_category",
  /** A field the channel's own definition requires that nothing fills; one group per field. */
  MISSING_FIELD: "missing_field",
  /** WhatsApp refused the item (whatsapp-catalogue Q8). */
  REFUSED: "refused",
} as const;
export type BulkFix = (typeof BULK_FIX)[keyof typeof BULK_FIX];

/** The bar (R1): every product of the shop in exactly one of these. */
export interface BulkCountsDTO {
  there: number;
  ready: number;
  needsFix: number;
  /** Taken off sale by the shop (archived): never sent, never asked to be fixed (Q4). */
  leftOut: number;
}

/** One group of products needing the same fix; a product with two problems is in two groups. */
export interface BulkFixGroupDTO {
  /** Unique on the page: the fix, and its fact or field where it has one. */
  key: string;
  fix: BulkFix;
  /** The fact's key for `MISSING_FACT` and `UNMAPPED_VALUE`, which readiness-fix's page takes. */
  fact: string | null;
  /** The fact's or field's own label, where the group has one. */
  label: string | null;
  productIds: string[];
}

export interface BulkOverviewDTO {
  source: ListingSource;
  /** False unless the connection is Connected (needs reconnecting, or WhatsApp still setting up): the counts show, nothing can be sent. */
  connected: boolean;
  counts: BulkCountsDTO;
  /** Largest first. */
  groups: BulkFixGroupDTO[];
}

/** A bulk run's life (bulk-publish D3): pages suggested, reviewed and ticked, sent, then done; a newer run sets an unsent one aside. */
export const BULK_RUN_STATE = {
  SUGGESTING: "suggesting",
  REVIEWING: "reviewing",
  SENDING: "sending",
  DONE: "done",
  SUPERSEDED: "superseded",
} as const;
export type BulkRunState = (typeof BULK_RUN_STATE)[keyof typeof BULK_RUN_STATE];

/** The review's two groups (R4): a new listing, or changes to one already there. */
export const BULK_RUN_ACTION = { CREATE: "create", UPDATE: "update" } as const;
export type BulkRunAction = (typeof BULK_RUN_ACTION)[keyof typeof BULK_RUN_ACTION];

/** What the send did with one product; its result on the marketplace shows on its listing as it always does (R5). */
export const BULK_OUTCOME = { WAITING: "waiting", QUEUED: "queued", SKIPPED: "skipped", REFUSED: "refused" } as const;
export type BulkOutcome = (typeof BULK_OUTCOME)[keyof typeof BULK_OUTCOME];

/** Why the send left a product. */
export const BULK_ITEM_REASON = {
  /** On the marketplace already, or on its way: never sent twice (R6). */
  ALREADY_THERE: "already_there",
  /** Saved since the review, or its listing moved: not sent unseen. */
  CHANGED: "changed",
  /** A send of its listing is still out. */
  SENDING: "sending",
  GONE: "gone",
} as const;
export type BulkItemReason = (typeof BULK_ITEM_REASON)[keyof typeof BULK_ITEM_REASON];

/** Why Send sent nothing (ux.md Refused and Stale rows). */
export const BULK_SEND_REFUSAL = {
  NOTHING_TICKED: "nothing_ticked",
  NOTHING_NEW: "nothing_new",
  /** Products saved since the review; `stale` counts them. */
  STALE: "stale",
  /** The run moved since the screen read it (another tab ticked), or it is not under review. */
  CHANGED: "changed",
  PAGES_NOT_CHOSEN: "pages_not_chosen",
  NOT_CONNECTED: "not_connected",
} as const;
export type BulkSendRefusal = (typeof BULK_SEND_REFUSAL)[keyof typeof BULK_SEND_REFUSAL];

/** A new listing's page (R3, Q2): sell on a page found by barcode, or make a new one; a family's member goes as its family. */
export interface BulkPageDTO {
  mode: "offer" | "new";
  externalId: string | null;
  title: string | null;
  family: boolean;
  chosen: boolean;
}

export interface BulkRunItemDTO {
  productId: string;
  name: string;
  action: BulkRunAction;
  ticked: boolean;
  /** Null until suggested, and for a change. */
  page: BulkPageDTO | null;
  /** The fields a change sends, as reviewed. */
  fields: string[];
  outcome: BulkOutcome;
  reason: BulkItemReason | null;
}

export interface BulkRunDTO {
  id: string;
  source: ListingSource;
  state: BulkRunState;
  /** Named by every change and by Send. */
  version: number;
  /** False on a marketplace whose new products are made in its own seller hub (R8). */
  createsHere: boolean;
  suggested: { done: number; of: number };
  /** Ticked products the send has taken, of those ticked (R5). */
  progress: { done: number; of: number };
  items: BulkRunItemDTO[];
}

export interface BulkSendResultDTO {
  refused: BulkSendRefusal | null;
  /** Products saved since the review, for "<n> changed since you reviewed". */
  stale: number;
  sending: number;
}
