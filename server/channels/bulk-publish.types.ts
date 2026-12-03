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
