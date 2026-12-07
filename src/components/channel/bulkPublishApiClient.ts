import { apiRequest } from "@/lib/api-client";
import type { BulkRunChangeInput, BulkRunSendInput } from "@/lib/validation/schemas/bulk-publish.schema";
import type { BulkOverviewDTO, BulkRunDTO, BulkSendResultDTO } from "@server/channels/bulk-publish.types";
import type { ListingSource } from "@server/channels/channel-connection.types";

/** The bulk page's calls (bulk-publish D1–D3): its counts and run, starting a run, ticking, and Send. */
export const bulkPublishApiClient = {
  overview(orgId: string, source: ListingSource, signal?: AbortSignal) {
    return apiRequest<{ overview: BulkOverviewDTO | null; run: BulkRunDTO | null }>(`/api/org/${orgId}/channels/${source}/bulk`, { signal });
  },

  start(orgId: string, source: ListingSource) {
    return apiRequest<BulkRunDTO>(`/api/org/${orgId}/channels/${source}/bulk`, { method: "POST" });
  },

  run(orgId: string, source: ListingSource, runId: string, signal?: AbortSignal) {
    return apiRequest<BulkRunDTO>(`/api/org/${orgId}/channels/${source}/bulk/${runId}`, { signal });
  },

  change(orgId: string, source: ListingSource, runId: string, body: BulkRunChangeInput) {
    return apiRequest<BulkRunDTO>(`/api/org/${orgId}/channels/${source}/bulk/${runId}`, { method: "PATCH", body });
  },

  send(orgId: string, source: ListingSource, runId: string, body: BulkRunSendInput) {
    return apiRequest<BulkSendResultDTO>(`/api/org/${orgId}/channels/${source}/bulk/${runId}/send`, { method: "POST", body });
  },
};
