import { apiRequest } from "@/lib/api-client";
import type { MarketplaceChannel } from "@server/channels/channel-connection.types";
import type { BulkPlacesDTO } from "@server/channels/sell-places.types";
import type {
  BatchAnswerResult, BatchReadResult, BatchSkipResult, BatchUndoResult, SelectionSaleResult, ValueField, ValuesResult,
  BatchCloseDTO, BatchCurrentDTO, BatchGroupDTO, BatchPhotoInput, BatchPhotoReport, BatchStartDTO, BatchVersionDTO, GroupSuggestionState, GroupWrite,
} from "@server/listing/bulk/batch.types";

const base = (orgId: string) => `/api/org/${encodeURIComponent(orgId)}/listing-batches`;

/** The batch's calls from the browser (bulk-photo-drop D12). Literal paths, so the reachability guard sees its callers. */
export const batchApiClient = {
  start(orgId: string): Promise<BatchStartDTO> {
    return apiRequest<BatchStartDTO>(`/api/org/${encodeURIComponent(orgId)}/listing-batches`, { method: "POST", body: {} });
  },

  /** One statement on the server when `since` is the version held; the batch in full otherwise (D6). */
  current(orgId: string, since?: number, signal?: AbortSignal): Promise<BatchCurrentDTO> {
    const url = `/api/org/${encodeURIComponent(orgId)}/listing-batches/current`;
    return apiRequest<BatchCurrentDTO>(since === undefined ? url : `${url}?since=${since}`, { signal });
  },

  registerPhotos(orgId: string, batchId: string, photos: BatchPhotoInput[], activeSeconds?: number): Promise<{ photosPicked: number }> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/photos`, { method: "POST", body: { photos, activeSeconds } });
  },

  reportPhoto(orgId: string, batchId: string, clientKey: string, report: BatchPhotoReport, activeSeconds?: number): Promise<{ ok: true }> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/photos/${encodeURIComponent(clientKey)}`, {
      method: "PATCH",
      body: { ...report, activeSeconds },
    });
  },

  close(orgId: string, batchId: string, activeSeconds?: number): Promise<BatchCloseDTO> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/close`, { method: "POST", body: { activeSeconds } });
  },

  /** Queues the sort (AI listing). A 202 with the batch now `SORTING`; the device then reads `current`. */
  sort(orgId: string, batchId: string, activeSeconds?: number): Promise<BatchVersionDTO> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/sort`, { method: "POST", body: { activeSeconds } });
  },

  /** Every photo in one group, free and with AI listing off: the way out of a sort that failed or never came. */
  sortMyself(orgId: string, batchId: string, activeSeconds?: number): Promise<BatchVersionDTO> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/sort-myself`, { method: "POST", body: { activeSeconds } });
  },

  /** The whole group list, against the version the device read (D4). */
  saveGroups(orgId: string, batchId: string, version: number, groups: GroupWrite[], activeSeconds?: number): Promise<BatchVersionDTO & { groups: BatchGroupDTO[] }> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/groups`, { method: "PUT", body: { version, groups, activeSeconds } });
  },

  /** Makes a draft of each checked group (free). A 202 with the batch now `MAKING`; drafts appear as `current` reads them. */
  make(orgId: string, batchId: string, activeSeconds?: number): Promise<BatchVersionDTO> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/make`, { method: "POST", body: { activeSeconds } });
  },

  /** "Try again" on a row whose suggestion failed or was never made: the form's ask on that product. */
  retrySuggestion(orgId: string, batchId: string, groupId: string, askId: string): Promise<{ suggestion: GroupSuggestionState; reason: string | null }> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/groups/${encodeURIComponent(groupId)}/suggest`, { method: "POST", body: { askId } });
  },

  /** "Apply to these": one answer to each ticked product, each with the version the queue showed (D7). */
  applyAnswer(orgId: string, batchId: string, factKey: string, answer: string | number | boolean, products: Array<{ productId: string; seenVersion: number }>, activeSeconds?: number): Promise<BatchAnswerResult> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/answers`, { method: "POST", body: { mode: "apply", factKey, answer, products, activeSeconds } });
  },

  /** "Not sure": the card leaves the queue for these products; nothing is written to them. */
  skipAnswer(orgId: string, batchId: string, factKey: string, productIds: string[], activeSeconds?: number): Promise<BatchSkipResult> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/answers`, { method: "POST", body: { mode: "skip", factKey, productIds, activeSeconds } });
  },

  /** A typed "Other", read as one of the fact's permitted answers (AI listing). */
  readAnswer(orgId: string, batchId: string, factKey: string, text: string, activeSeconds?: number, signal?: AbortSignal): Promise<BatchReadResult> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/answers/read`, { method: "POST", body: { factKey, text, activeSeconds }, signal });
  },

  undoAnswer(orgId: string, batchId: string, answerId: string, activeSeconds?: number): Promise<BatchUndoResult> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/answers/${encodeURIComponent(answerId)}/undo`, { method: "POST", body: { activeSeconds } });
  },

  /** One price, MRP, weight or stock for a selection, after the read-back was confirmed (D8). */
  setValues(
    orgId: string, batchId: string,
    body: { field: ValueField; amount: number; confirmUnusual?: boolean; locationId?: string; products: Array<{ productId: string; seenVersion: number }>; activeSeconds?: number },
  ): Promise<ValuesResult> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/values`, { method: "POST", body });
  },

  /** Put on sale for each ticked product on its own (D9). */
  putOnSale(orgId: string, batchId: string, products: Array<{ productId: string; seenVersion: number }>, activeSeconds?: number, channels: MarketplaceChannel[] = []): Promise<SelectionSaleResult> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/put-on-sale`, { method: "POST", body: { products, channels, activeSeconds } });
  },

  /** B7's counts per marketplace for the ticked products (sale-preview D5); a read, so it is safe to repeat. */
  salePreview(orgId: string, batchId: string, productIds: string[], signal?: AbortSignal): Promise<BulkPlacesDTO> {
    return apiRequest(`${base(orgId)}/${encodeURIComponent(batchId)}/put-on-sale/preview?ids=${productIds.map(encodeURIComponent).join(",")}`, { signal, retrySafe: true });
  },
};
