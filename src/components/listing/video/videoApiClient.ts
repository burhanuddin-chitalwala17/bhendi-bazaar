import { apiRequest } from "@/lib/api-client";
import type { VideoCancelDTO, VideoPartLinksDTO, VideoReadDTO, VideoUploadDTO } from "@server/content/video/video.types";

/**
 * Where a video read's calls live (video-input D3, D5, D10): the shop's own portal, or the team's twin of it. Literal paths, so the
 * reachability guard sees every caller. The upload and polling hooks build on this in the screen units; the part's own PUT to the
 * private store is made there, with a `fetch` the client-call guard will name.
 */
const base = (orgId: string, productId: string, team: boolean) =>
  team ? `/api/admin/products/${encodeURIComponent(productId)}/video-reads` : `/api/org/${encodeURIComponent(orgId)}/products/${encodeURIComponent(productId)}/video-reads`;

export interface VideoCreateBody {
  askId: string;
  mime: string;
  durationMs: number;
  bytes: number;
  showToBuyers: boolean;
}

export const videoApiClient = {
  create(orgId: string, productId: string, input: VideoCreateBody, team: boolean, signal?: AbortSignal) {
    return apiRequest<VideoUploadDTO>(base(orgId, productId, team), { method: "POST", body: input, signal });
  },

  parts(orgId: string, productId: string, readId: string, partNumbers: number[], team: boolean, signal?: AbortSignal) {
    return apiRequest<VideoPartLinksDTO>(`${base(orgId, productId, team)}/${encodeURIComponent(readId)}/parts`, { method: "POST", body: { partNumbers }, signal });
  },

  uploaded(orgId: string, productId: string, readId: string, team: boolean, signal?: AbortSignal) {
    return apiRequest<VideoReadDTO>(`${base(orgId, productId, team)}/${encodeURIComponent(readId)}/uploaded`, { method: "POST", signal });
  },

  read(orgId: string, productId: string, readId: string, team: boolean, signal?: AbortSignal) {
    return apiRequest<VideoReadDTO>(`${base(orgId, productId, team)}/${encodeURIComponent(readId)}`, { signal });
  },

  /** The product's newest read; the device polls it while the video is being read (D5). */
  latest(orgId: string, productId: string, team: boolean, signal?: AbortSignal) {
    return apiRequest<VideoReadDTO | null>(`${base(orgId, productId, team)}?latest`, { signal });
  },

  cancel(orgId: string, productId: string, readId: string, team: boolean, signal?: AbortSignal) {
    return apiRequest<VideoCancelDTO>(`${base(orgId, productId, team)}/${encodeURIComponent(readId)}`, { method: "DELETE", signal });
  },
};
