import { apiRequest } from "@/lib/api-client";
import type {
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
};
