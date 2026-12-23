import { apiRequest, TRANSFER_TIMEOUT_MS } from "@/lib/api-client";
import type { VideoCancelDTO, VideoPartLinksDTO, VideoReadDTO, VideoRetryDTO, VideoUploadDTO, VideoUseDTO } from "@server/content/video/video.types";

/**
 * Where a video read's calls live (video-input D3, D5, D10): the shop's own portal, or the team's twin of it. Literal paths, so the
 * reachability guard sees every caller. The upload and polling hooks build on this in the screen units; the part's own PUT to the
 * private store is `putPart`: a `fetch` the client-call guard names, because the store answers bytes, not our envelope.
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

export interface VideoUseBody {
  frames: number[];
  text: string | null;
  notes: string;
}

export const videoApiClient = {
  create(orgId: string, productId: string, input: VideoCreateBody, team: boolean, signal?: AbortSignal) {
    return apiRequest<VideoUploadDTO>(base(orgId, productId, team), { method: "POST", body: input, signal });
  },

  parts(orgId: string, productId: string, readId: string, partNumbers: number[], team: boolean, signal?: AbortSignal) {
    return apiRequest<VideoPartLinksDTO>(`${base(orgId, productId, team)}/${encodeURIComponent(readId)}/parts`, { method: "POST", body: { partNumbers }, signal });
  },

  /** One part's bytes straight to the private store at its signed link; no content type, none was signed. */
  async putPart(url: string, bytes: Blob, signal?: AbortSignal): Promise<void> {
    const response = await fetch(url, { method: "PUT", body: bytes, signal: signal ?? AbortSignal.timeout(TRANSFER_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`A part of the video did not upload: ${response.status}`);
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

  /** Use this video: the ticked frames, the words as corrected and the notes typed since; nothing is charged (D6). */
  use(orgId: string, productId: string, readId: string, input: VideoUseBody, team: boolean, signal?: AbortSignal) {
    return apiRequest<VideoUseDTO>(`${base(orgId, productId, team)}/${encodeURIComponent(readId)}/use`, { method: "POST", body: input, signal });
  },

  /** Try again after a read that failed passing (D8). */
  retry(orgId: string, productId: string, readId: string, team: boolean, signal?: AbortSignal) {
    return apiRequest<VideoRetryDTO>(`${base(orgId, productId, team)}/${encodeURIComponent(readId)}/retry`, { method: "POST", body: {}, signal });
  },
};
