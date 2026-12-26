import { BULK_COPY } from "./bulk-copy";
import { SORT_FAILURE } from "@server/listing/bulk/batch.types";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** The name of the month after this one in India, where a monthly limit lifts on the 1st ("more from 1 January"). */
export function nextMonthName(now: Date = new Date()): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return MONTHS[(ist.getUTCMonth() + 1) % 12];
}

/** The spend guard's refusal codes a sort that was paused carries after the colon (`pausedBecause`). */
const SPEND_MONTHLY = new Set(["SHOP_MONTH", "SHOP_MONEY", "LISTING_MONTH", "CEILING", "IMAGE_MONTH"]);

/** A refusal's reason in the shop's words, from the deck's Reasons list. */
export function pauseReasonWords(code: string, now: Date = new Date()): string {
  if (SPEND_MONTHLY.has(code)) return BULK_COPY.reasons.month(nextMonthName(now));
  if (code === "SHOP_DAY") return BULK_COPY.reasons.day;
  return BULK_COPY.reasons.off;
}

export const SORT_KIND = { FAILED: "failed", PAUSED: "paused", OFF: "off" } as const;
export type SortFailure = { kind: typeof SORT_KIND.FAILED } | { kind: typeof SORT_KIND.PAUSED; reason: string } | { kind: typeof SORT_KIND.OFF } | null;

/** What a sort that ended in one group says for itself (B3). `failedReason` is the batch's own code. */
export function sortFailureOf(failedReason: string | null, now: Date = new Date()): SortFailure {
  if (!failedReason) return null;
  if (failedReason === SORT_FAILURE.FEATURE_OFF) return { kind: SORT_KIND.OFF };
  if (failedReason.startsWith(`${SORT_FAILURE.PAUSED}:`)) return { kind: SORT_KIND.PAUSED, reason: pauseReasonWords(failedReason.slice(SORT_FAILURE.PAUSED.length + 1), now) };
  return { kind: SORT_KIND.FAILED };
}

/** "3 minutes" / "2 hours": an age for "Waiting to start · {age}". */
export function ageWords(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return minutes === 1 ? "1 minute" : `${minutes} minutes`;
  const hours = Math.floor(minutes / 60);
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

/** The size of the shrunk photos in whole megabytes, never less than 1 for a batch that has any. */
export function megabytes(bytes: number): number {
  return bytes <= 0 ? 0 : Math.max(1, Math.round(bytes / 1_000_000));
}

/** After the first five photos, the minutes left at the pace they went up; null before that (B1 Slow). */
export function minutesLeft(durationsMs: readonly number[], remaining: number): number | null {
  if (durationsMs.length < 5 || remaining <= 0) return null;
  const average = durationsMs.reduce((sum, ms) => sum + ms, 0) / durationsMs.length;
  return Math.max(1, Math.ceil((average * remaining) / 60_000));
}
