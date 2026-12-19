import { ApiError } from "@/lib/api-error";
import { ASSIST_REFUSAL, ASSIST_PROBLEM, ASSIST_REASON_PATH } from "@server/listing/assist.types";
import { OFFLINE_MESSAGE } from "@/lib/api-client";

/** Notes are at most this long and the counter shows from `NOTES_COUNTER_FROM` (Q22); the server enforces its own setting. */
export const NOTES_MAX_CHARS = 2_000;
export const NOTES_COUNTER_FROM = 1_800;
/** Past this the panel says it is taking longer (ux.md W2 Slow); the request itself stops at 15 seconds (Q20). */
export const SLOW_AFTER_MS = 10_000;
/** After this many asks on one product, the next counts as another product (programme Q31, Q21). */
export const ASKS_BEFORE_COUNTING = 3;
/** A long offer or description shows a few lines with "Show all" (ux.md W3 Long content). */
export const OFFER_CLAMP_CHARS = 100;
export const DESCRIPTION_CLAMP_CHARS = 300;

export const PANEL = {
  IDLE: "idle",
  NO_PHOTO: "no_photo",
  PHOTOS_FAILED: "photos_failed",
  WAITING_UPLOAD: "waiting_upload",
  OFFLINE: "offline",
  REFUSED: "refused",
  UNAVAILABLE_NOW: "unavailable_now",
  WRITING: "writing",
  FAILED: "failed",
  PHOTO_REFUSED: "photo_refused",
  NOTHING_USABLE: "nothing_usable",
  PHOTOS_CHANGED: "photos_changed",
  DONE: "done",
} as const;
export type PanelKind = (typeof PANEL)[keyof typeof PANEL];

/** What the panel shows; `message` is the server's own words for a refusal (the limit, the month). */
export interface PanelState {
  kind: PanelKind;
  message?: string;
}

const LIMIT_REASONS: readonly string[] = [
  ASSIST_REFUSAL.SHOP_DAY,
  ASSIST_REFUSAL.SHOP_MONTH,
  ASSIST_REFUSAL.SHOP_MONEY,
  ASSIST_REFUSAL.LISTING_MONTH,
  ASSIST_REFUSAL.CEILING,
];
const OFF_REASONS: readonly string[] = [ASSIST_REFUSAL.PLATFORM_OFF, ASSIST_REFUSAL.FEATURE_OFF];

/** The reason code a refusal carries under `details`, for the device to map to its words (D16). */
export const reasonOf = (error: ApiError): string | null => error.details.find((detail) => detail.path === ASSIST_REASON_PATH)?.message ?? null;

/** How a failed ask reads on screen. The server's words for a limit are shown as sent; the sentence after them is the panel's. */
export function failureOf(error: unknown): PanelState {
  if (!(error instanceof ApiError)) return { kind: PANEL.FAILED };
  const reason = reasonOf(error);
  if (reason && LIMIT_REASONS.includes(reason)) return { kind: PANEL.REFUSED, message: error.message };
  if (reason && OFF_REASONS.includes(reason)) return { kind: PANEL.UNAVAILABLE_NOW };
  if (reason === ASSIST_PROBLEM.NO_PHOTO) return { kind: PANEL.NO_PHOTO };
  // The shop's own route refuses a switched-off feature before the handler, with its own status.
  if (error.status === 403) return { kind: PANEL.UNAVAILABLE_NOW };
  if (error.status === 0 && error.message === OFFLINE_MESSAGE) return { kind: PANEL.OFFLINE };
  return { kind: PANEL.FAILED };
}

/** A timeout may have been applied by the server just before it: the form re-reads the draft (D8). */
export const isTimeout = (error: unknown): boolean => error instanceof ApiError && error.status === 0 && error.message !== OFFLINE_MESSAGE;

export interface PhotoCounts {
  /** Photographs in the gallery, which the server reads from the product's own saved rows. */
  landed: number;
  /** Photographs still going up (the gallery's upload, or the offline queue's). */
  uploading: number;
  /** Photographs that did not go up. */
  failed: number;
}

/** What a tap does before any call (ux.md W1 Empty, Loading). */
export function photoGate(photos: PhotoCounts): PanelKind | null {
  if (photos.uploading > 0) return PANEL.WAITING_UPLOAD;
  if (photos.landed > 0) return null;
  return photos.failed > 0 ? PANEL.PHOTOS_FAILED : PANEL.NO_PHOTO;
}

/** The questions shown under the panel; the rest wait on Review (ux.md W4 Many items). */
export const QUESTIONS_SHOWN = 3;

/** Photographs the person gave, as the notice "Written from {n} of your photos." counts them: those that landed and those that did not. */
export const photoCountsFor = (photos: PhotoCounts): number => photos.landed + photos.failed;
