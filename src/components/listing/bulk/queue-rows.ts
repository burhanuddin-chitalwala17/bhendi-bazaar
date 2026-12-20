import { GROUP_SUGGESTION, ROW_STATE, type BatchRowDTO } from "@server/listing/bulk/batch.types";
import { BULK_COPY } from "./bulk-copy";
import { ageWords, pauseReasonWords } from "./bulk-words";
import { missingNames } from "./bulk-format";

/** A row still writing past this long reads "Still writing…" (B4 Slow). */
export const STILL_WRITING_MS = 2 * 60_000;
/** A row waiting past this long shows its age: the worker may be down (B4 Stale). */
export const WAITING_AGE_MS = 5 * 60_000;
/** Past this many rows the filter chips show (B4 Many items). */
export const FILTER_FROM = 8;

export const FILTER = { ALL: "all", READY: "ready", NEEDS: "needs", WRITING: "writing" } as const;
export type QueueFilter = (typeof FILTER)[keyof typeof FILTER];

export type RowTone = "success" | "warning" | "info" | "neutral";

/** What a row says of itself: its state in the deck's words, and a second line of what it still needs. */
export interface RowWords {
  label: string;
  tone: RowTone;
  /** "Needs 2 · Price, Stock" under a suggestion's own words, else empty. */
  detail: string;
  /** "Try again" is offered: the suggestion failed. */
  retry: boolean;
}

const needsLine = (row: BatchRowDTO): string => (row.missing.length > 0 ? BULK_COPY.queue.needs(row.missing.length, missingNames(row.missing)) : "");

/** One row's words (ux.md B4 "Row states"). Pure, so a test can pin each state. */
export function rowWords(row: BatchRowDTO, now: number): RowWords {
  const g = row.group;
  switch (row.state) {
    case ROW_STATE.ON_SALE:
      return { label: BULK_COPY.queue.onSale, tone: "success", detail: "", retry: false };
    case ROW_STATE.UNMADE:
      return { label: BULK_COPY.queue.waiting, tone: "neutral", detail: "", retry: false };
    case ROW_STATE.WAITING: {
      const queued = g.suggestionQueuedAt ? now - new Date(g.suggestionQueuedAt).getTime() : 0;
      return { label: queued >= WAITING_AGE_MS ? BULK_COPY.queue.waitingAge(ageWords(queued)) : BULK_COPY.queue.waiting, tone: "neutral", detail: "", retry: false };
    }
    case ROW_STATE.WRITING: {
      const running = g.suggestionStartedAt ? now - new Date(g.suggestionStartedAt).getTime() : 0;
      return { label: running >= STILL_WRITING_MS ? BULK_COPY.queue.stillWriting : BULK_COPY.queue.writing, tone: "info", detail: "", retry: false };
    }
    default:
      break;
  }
  if (g.suggestion === GROUP_SUGGESTION.FAILED) return { label: BULK_COPY.queue.writeYourself, tone: "warning", detail: needsLine(row), retry: true };
  if (g.suggestion === GROUP_SUGGESTION.NONE) return { label: BULK_COPY.queue.noSuggestion, tone: "warning", detail: needsLine(row), retry: false };
  if (row.state === ROW_STATE.READY) return { label: BULK_COPY.queue.ready, tone: "success", detail: "", retry: false };
  return { label: needsLine(row), tone: "warning", detail: "", retry: false };
}

/** Rows the queue lists: a removed draft is gone from it. */
export const visibleRows = (rows: readonly BatchRowDTO[]): BatchRowDTO[] => rows.filter((row) => row.state !== ROW_STATE.REMOVED);

export function filterRows(rows: readonly BatchRowDTO[], filter: QueueFilter): BatchRowDTO[] {
  switch (filter) {
    case FILTER.READY: return rows.filter((r) => r.state === ROW_STATE.READY);
    case FILTER.NEEDS: return rows.filter((r) => r.state === ROW_STATE.NEEDS);
    case FILTER.WRITING: return rows.filter((r) => r.state === ROW_STATE.WAITING || r.state === ROW_STATE.WRITING || r.state === ROW_STATE.UNMADE);
    default: return [...rows];
  }
}

/** The ids "Put ready ones on sale" ticks. */
export const readyIds = (rows: readonly BatchRowDTO[]): string[] => rows.flatMap((r) => (r.state === ROW_STATE.READY && r.product ? [r.product.id] : []));

/** The banner when a limit left drafts without a suggestion: how many, and why in the deck's words. */
export function noSuggestionBanner(rows: readonly BatchRowDTO[], now: Date = new Date()): string | null {
  const none = rows.filter((r) => r.group.suggestion === GROUP_SUGGESTION.NONE && r.state !== ROW_STATE.REMOVED && r.state !== ROW_STATE.ON_SALE);
  if (none.length === 0) return null;
  const reason = pauseReasonWords(none[0]!.group.suggestionReason ?? "", now);
  return none.length === 1 ? BULK_COPY.queue.noSuggestionBannerOne(reason) : BULK_COPY.queue.noSuggestionBanner(none.length, reason);
}
