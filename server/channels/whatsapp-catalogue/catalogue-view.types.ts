/** What the WhatsApp card and its details say of the catalogue (whatsapp-catalogue ux.md, D7, Q8). */

/** The card line's state: one row of ux.md's state matrix each. */
export const CATALOGUE_LINE = {
  FIRST_USE: "first_use",
  EMPTY: "empty",
  SUCCESS: "success",
  RETRYABLE: "retryable",
  STALE: "stale",
  STOPPED: "stopped",
} as const;
export type CatalogueLine = (typeof CATALOGUE_LINE)[keyof typeof CATALOGUE_LINE];

/** The left-out reasons the shop is shown; "not live" never is (ux.md copy deck). */
export const SHOWN_LEFT_OUT = ["no_photo", "no_description", "ai_only"] as const;
export type ShownLeftOut = (typeof SHOWN_LEFT_OUT)[number];

export interface WhatsAppCatalogueDTO {
  line: CatalogueLine;
  /** Items WhatsApp holds from us. */
  inCatalogue: number;
  /** Items going in the sync under way or the next one. */
  waiting: number;
  /** First use: of how many products the first send is adding. */
  total: number;
  leftOut: number;
  /** Left out, by why: R8's AI-only among them (spec A5). */
  leftOutBy: Partial<Record<ShownLeftOut, number>>;
  refused: number;
  /** The last finished batch; null before the first. */
  updatedAt: string | null;
}

export interface CatalogueDetailRowDTO {
  productId: string;
  name: string;
  /** Meta's own sentence, cut to 300 characters; refused rows only (spec R10). */
  metaReason: string | null;
}

export interface CatalogueDetailsDTO {
  inCatalogue: number;
  leftOut: Array<{ reason: ShownLeftOut; count: number; products: CatalogueDetailRowDTO[] }>;
  refused: { count: number; products: CatalogueDetailRowDTO[] };
}

/** Sync now's answer: queued, or there is no live catalogue to sync. */
export const CATALOGUE_SYNC_RESULT = { QUEUED: "queued", NOT_LIVE: "not_live" } as const;
export type CatalogueSyncNowResult = (typeof CATALOGUE_SYNC_RESULT)[keyof typeof CATALOGUE_SYNC_RESULT];

/** `queuedAt` is the server's clock, so the page waits for an update after it, never the phone's time. */
export interface CatalogueSyncNowDTO {
  result: CatalogueSyncNowResult;
  queuedAt: string | null;
}
