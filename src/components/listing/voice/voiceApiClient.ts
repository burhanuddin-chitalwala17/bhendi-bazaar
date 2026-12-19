import { apiRequest, TRANSFER_TIMEOUT_MS } from "@/lib/api-client";
import type { VoiceDeliveryDTO, VoiceNoteDTO, VoiceUploadDTO } from "@server/content/voice/voice.types";
import type { VoiceBox } from "@server/content/voice/voice.constants";

/**
 * Where a spoken note's calls live (voice-input D3, D6, D7): the shop's own portal, or the team's twin of it. Literal paths, so
 * the reachability guard sees every caller. The recorder's hooks build on this in the screen units.
 */
const base = (orgId: string, productId: string, team: boolean) =>
  team ? `/api/admin/products/${encodeURIComponent(productId)}/voice-notes` : `/api/org/${encodeURIComponent(orgId)}/products/${encodeURIComponent(productId)}/voice-notes`;

export const voiceApiClient = {
  create(orgId: string, productId: string, input: { box: VoiceBox; factKey?: string | null; mime: string; durationMs: number; bytes: number }, team: boolean, signal?: AbortSignal) {
    return apiRequest<VoiceUploadDTO>(base(orgId, productId, team), { method: "POST", body: input, signal });
  },

  /** The bytes go straight to the private store at the signed link, with exactly the content type that was signed. */
  async upload(uploadUrl: string, contentType: string, recording: Blob, signal?: AbortSignal): Promise<void> {
    const response = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": contentType }, body: recording, signal: signal ?? AbortSignal.timeout(TRANSFER_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`The recording did not upload: ${response.status}`);
  },

  uploaded(orgId: string, productId: string, noteId: string, team: boolean, signal?: AbortSignal) {
    return apiRequest<VoiceNoteDTO>(`${base(orgId, productId, team)}/${encodeURIComponent(noteId)}/uploaded`, { method: "POST", signal });
  },

  state(orgId: string, productId: string, noteId: string, team: boolean, signal?: AbortSignal) {
    return apiRequest<VoiceNoteDTO>(`${base(orgId, productId, team)}/${encodeURIComponent(noteId)}`, { signal });
  },

  delivered(orgId: string, productId: string, noteId: string, team: boolean, signal?: AbortSignal) {
    return apiRequest<VoiceDeliveryDTO>(`${base(orgId, productId, team)}/${encodeURIComponent(noteId)}/delivered`, { method: "POST", signal });
  },

  undelivered(orgId: string, productId: string, box: VoiceBox, factKey: string | null, team: boolean, signal?: AbortSignal) {
    const query = new URLSearchParams({ box, ...(factKey ? { factKey } : {}) });
    return apiRequest<VoiceNoteDTO[]>(`${base(orgId, productId, team)}?${query}`, { signal });
  },
};
