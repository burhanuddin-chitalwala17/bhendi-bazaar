import { apiRequest } from "@/lib/api-client";
import type { CampaignDraftBody } from "@/lib/validation/schemas/campaign.schema";
import type { CampaignDTO, CampaignProductPageDTO, CampaignReviewDTO } from "@server/campaigns/campaign.types";

/** The campaign editor's calls (whatsapp-campaigns R1–R3, R5): save the draft, review it, send or schedule what was reviewed, stop, cancel, send a late one. */
export const campaignsApiClient = {
  create(orgId: string, body: CampaignDraftBody) {
    return apiRequest<{ campaign: CampaignDTO }>(`/api/org/${orgId}/campaigns`, { method: "POST", body });
  },
  edit(orgId: string, id: string, body: CampaignDraftBody & { version: number }) {
    return apiRequest<{ campaign: CampaignDTO }>(`/api/org/${orgId}/campaigns/${id}`, { method: "PATCH", body });
  },
  /** One page of the shop's live WhatsApp catalogue matching a name or SKU (Q24). */
  products(orgId: string, q: string, page: number, signal?: AbortSignal) {
    return apiRequest<CampaignProductPageDTO>(`/api/org/${orgId}/campaigns/products?${new URLSearchParams({ q, page: String(page) })}`, { signal });
  },
  review(orgId: string, id: string) {
    return apiRequest<{ review: CampaignReviewDTO }>(`/api/org/${orgId}/campaigns/${id}/review`, { method: "POST" });
  },
  /** `count` is the number on the button the shop tapped (Q3). */
  send(orgId: string, id: string, body: { version: number; count: number }) {
    return apiRequest<{ campaign: CampaignDTO }>(`/api/org/${orgId}/campaigns/${id}/send`, { method: "POST", body });
  },
  schedule(orgId: string, id: string, body: { version: number; count: number }) {
    return apiRequest<{ campaign: CampaignDTO }>(`/api/org/${orgId}/campaigns/${id}/schedule`, { method: "POST", body });
  },
  stop(orgId: string, id: string) {
    return apiRequest<{ campaign: CampaignDTO }>(`/api/org/${orgId}/campaigns/${id}/stop`, { method: "POST" });
  },
  cancel(orgId: string, id: string) {
    return apiRequest<{ campaign: CampaignDTO }>(`/api/org/${orgId}/campaigns/${id}/cancel`, { method: "POST" });
  },
  /** Send now on a late campaign (ux.md journey 6). */
  resume(orgId: string, id: string) {
    return apiRequest<{ campaign: CampaignDTO }>(`/api/org/${orgId}/campaigns/${id}/resume`, { method: "POST" });
  },
};
