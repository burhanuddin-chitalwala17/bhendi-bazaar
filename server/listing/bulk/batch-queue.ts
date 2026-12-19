import type { BatchProductSummary } from "@server/catalog/product-batch.types";
import type { OpenBatch } from "./batch.read.repository";
import {
  BATCH_STATE, GROUP_SUGGESTION, ROW_STATE,
  type BatchGroupDTO, type BatchRowDTO, type BatchState, type BatchSummaryDTO, type RowState,
} from "./batch.types";

export const toGroupDTO = (g: OpenBatch["groups"][number]): BatchGroupDTO => ({
  id: g.id, position: g.position, label: g.label, notSure: g.notSure, familyKey: g.familyKey,
  colours: (g.colours ?? {}) as Record<string, string>, photoAssetIds: g.photoAssetIds, productId: g.productId,
  suggestion: g.suggestion, suggestionReason: g.suggestionReason,
  suggestionQueuedAt: g.suggestionQueuedAt, suggestionStartedAt: g.suggestionStartedAt,
});

/**
 * What a queue row says (ux.md B4), from its group and its product. Pure: the read, the summary and the finished rule all
 * come from this one function, so the counts cannot disagree with the rows (A5).
 */
export function rowState(group: Pick<BatchGroupDTO, "productId" | "suggestion">, product: BatchProductSummary | null): RowState {
  if (group.productId === null) return ROW_STATE.UNMADE;
  if (product === null) return ROW_STATE.REMOVED;
  if (product.onSale) return ROW_STATE.ON_SALE;
  if (group.suggestion === GROUP_SUGGESTION.WAITING) return ROW_STATE.WAITING;
  if (group.suggestion === GROUP_SUGGESTION.WRITING) return ROW_STATE.WRITING;
  return product.missing.length > 0 ? ROW_STATE.NEEDS : ROW_STATE.READY;
}

const SETTLED: ReadonlySet<RowState> = new Set([ROW_STATE.ON_SALE, ROW_STATE.REMOVED]);
const COUNTED: ReadonlySet<RowState> = new Set([ROW_STATE.ON_SALE, ROW_STATE.WAITING, ROW_STATE.WRITING, ROW_STATE.NEEDS, ROW_STATE.READY]);

export function summarise(rows: readonly Pick<BatchRowDTO, "state">[]): BatchSummaryDTO {
  const count = (...states: RowState[]) => rows.filter((r) => states.includes(r.state)).length;
  return {
    products: rows.filter((r) => COUNTED.has(r.state)).length,
    ready: count(ROW_STATE.READY),
    needs: count(ROW_STATE.NEEDS),
    writing: count(ROW_STATE.WAITING, ROW_STATE.WRITING),
    onSale: count(ROW_STATE.ON_SALE),
  };
}

/** Every group's product is on sale or removed (D1). Drafts must exist: a batch still sorting is not finished. */
export function reportsFinished(state: BatchState, rows: readonly Pick<BatchRowDTO, "state">[]): boolean {
  return state === BATCH_STATE.QUEUE && rows.length > 0 && rows.every((r) => SETTLED.has(r.state));
}

/** Products still to finish, for B9's line: made, not on sale, not removed. */
export const toFinish = (rows: readonly Pick<BatchRowDTO, "state">[]): number =>
  rows.filter((r) => COUNTED.has(r.state) && r.state !== ROW_STATE.ON_SALE).length;
