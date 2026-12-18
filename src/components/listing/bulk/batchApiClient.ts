import { apiRequest } from "@/lib/api-client";
import type {
  BatchCloseDTO, BatchCurrentDTO, BatchPhotoInput, BatchPhotoReport, BatchStartDTO,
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
};
