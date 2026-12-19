import { apiRequest } from "@/lib/api-client";
import type { ChatDTO, ChatPageDTO, ChatSwitchTo } from "@server/listing/chat/chat.types";

const base = (orgId: string, productId: string) => `/api/org/${encodeURIComponent(orgId)}/products/${encodeURIComponent(productId)}/chat`;

/** The chat's calls from the browser (listing-chat D12). Literal paths, so the reachability guard sees its callers; units 2 and 3 add the sets and the read. */
export const chatApiClient = {
  /** The chat as it opens: the latest page, the questions and the product's state. */
  open(orgId: string, productId: string, signal?: AbortSignal): Promise<ChatDTO> {
    return apiRequest<ChatDTO>(base(orgId, productId), { signal });
  },

  /** Earlier messages while scrolling up (R15). */
  before(orgId: string, productId: string, messageId: string, signal?: AbortSignal): Promise<ChatPageDTO> {
    return apiRequest<ChatPageDTO>(`${base(orgId, productId)}?before=${encodeURIComponent(messageId)}`, { signal });
  },

  /** Messages since the newest one held, when the chat regains focus and every 30 s while open. */
  after(orgId: string, productId: string, messageId: string, signal?: AbortSignal): Promise<ChatPageDTO> {
    return apiRequest<ChatPageDTO>(`${base(orgId, productId)}?after=${encodeURIComponent(messageId)}`, { signal });
  },

  /** Counted for M8; the move itself never waits on it. */
  switched(orgId: string, productId: string, to: ChatSwitchTo, question: string | null): Promise<{ ok: true }> {
    return apiRequest(`${base(orgId, productId)}/switch`, { method: "POST", body: { to, question } });
  },
};
