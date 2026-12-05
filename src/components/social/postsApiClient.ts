import { apiRequest } from "@/lib/api-client";
import type { IgPlaceDTO } from "@server/channels/instagram-fields.types";
import type { PostDraftDTO, PostReleaseResultDTO, StatusHandoffStateDTO } from "@server/social/post.types";
import type { PostDraftInput, PostDraftSaveInput, PostReleaseInput, PostScheduleInput } from "@/lib/validation/schemas/post.schema";

/** The composer's calls (post-composer D3); autosave carries the version, and a 409 re-reads with `get`. */
export const postsApiClient = {
  create(orgId: string, body: PostDraftInput) {
    return apiRequest<{ post: PostDraftDTO }>(`/api/org/${orgId}/posts`, { method: "POST", body });
  },
  get(orgId: string, id: string) {
    return apiRequest<{ post: PostDraftDTO }>(`/api/org/${orgId}/posts/${id}`);
  },
  save(orgId: string, id: string, body: PostDraftSaveInput) {
    return apiRequest<{ post: PostDraftDTO }>(`/api/org/${orgId}/posts/${id}`, { method: "PUT", body });
  },
  schedule(orgId: string, id: string, body: PostScheduleInput) {
    return apiRequest<{ post: PostDraftDTO }>(`/api/org/${orgId}/posts/${id}/schedule`, { method: "POST", body });
  },
  cancel(orgId: string, id: string) {
    return apiRequest<{ post: PostDraftDTO }>(`/api/org/${orgId}/posts/${id}/cancel`, { method: "POST" });
  },
  duplicate(orgId: string, id: string) {
    return apiRequest<{ post: PostDraftDTO }>(`/api/org/${orgId}/posts/${id}/duplicate`, { method: "POST" });
  },
  /** Post now or a time for waiting, held, late or failed places (D5, D6, D8, Q22). */
  release(orgId: string, body: PostReleaseInput) {
    return apiRequest<PostReleaseResultDTO>(`/api/org/${orgId}/posts/release`, { method: "POST", body });
  },
  /** The Status handoff's "I've posted it" and Mark as skipped (whatsapp-status-kit D4). */
  markStatusPosted(orgId: string, id: string) {
    return apiRequest<{ status: StatusHandoffStateDTO }>(`/api/org/${orgId}/posts/${id}/status/posted`, { method: "POST" });
  },
  markStatusSkipped(orgId: string, id: string) {
    return apiRequest<{ status: StatusHandoffStateDTO }>(`/api/org/${orgId}/posts/${id}/status/skipped`, { method: "POST" });
  },
  /** The "More for Instagram" Location search (instagram-publishing D5). */
  searchPlaces(orgId: string, q: string, signal?: AbortSignal) {
    return apiRequest<{ places: IgPlaceDTO[] }>(`/api/org/${orgId}/channels/instagram/places?q=${encodeURIComponent(q)}`, { signal });
  },
};
