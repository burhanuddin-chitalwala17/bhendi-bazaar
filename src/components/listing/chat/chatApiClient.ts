import { apiRequest } from "@/lib/api-client";
import type { ChatDTO, ChatPageDTO, ChatReadResult, ChatSetInput, ChatSetResult, ChatSwitchTo, ChatUndoInput, ChatUndoResult, CopyPreviewDTO } from "@server/listing/chat/chat.types";

/** What "Same as…" reads of each product: its name and category. */
export interface ShopProductsDTO {
  products: Array<{ id: string; name: string; categoryId: string; category: { id: string; name: string } }>;
}

const base = (orgId: string, productId: string) => `/api/org/${encodeURIComponent(orgId)}/products/${encodeURIComponent(productId)}/chat`;

/** The chat's calls from the browser (listing-chat D12). Literal paths, so the reachability guard sees its callers; units 2 and 3 add the sets and the read. */
export const chatApiClient = {
  /** The chat as it opens: the latest page, the questions and the product's state. */
  open(orgId: string, productId: string, signal?: AbortSignal, fresh = false): Promise<ChatDTO> {
    return apiRequest<ChatDTO>(`${base(orgId, productId)}${fresh ? "?fresh=1" : ""}`, { signal });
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

  /** Save answers, All correct or Copy answers: one set, sent once with a device-made `setId` (D3). */
  saveSet(orgId: string, productId: string, set: ChatSetInput): Promise<ChatSetResult> {
    return apiRequest<ChatSetResult>(`${base(orgId, productId)}/sets`, { method: "POST", body: set });
  },

  undo(orgId: string, productId: string, undo: ChatUndoInput): Promise<ChatUndoResult> {
    return apiRequest<ChatUndoResult>(`${base(orgId, productId)}/undo`, { method: "POST", body: undo });
  },

  /** One typed message read as an answer, a field, numbers or neither; shown back, never saved by this call (D4). */
  read(orgId: string, productId: string, body: { askId: string; text: string; factKey: string | null; messageKey?: string }, signal?: AbortSignal, timeoutMs?: number): Promise<ChatReadResult> {
    return apiRequest<ChatReadResult>(`${base(orgId, productId)}/read`, { method: "POST", body, signal, timeoutMs });
  },

  /** What Same as… would copy from one of the shop's products (D6). */
  copyPreview(orgId: string, productId: string, fromProductId: string, signal?: AbortSignal): Promise<CopyPreviewDTO> {
    return apiRequest<CopyPreviewDTO>(`${base(orgId, productId)}/copy-preview?from=${encodeURIComponent(fromProductId)}`, { signal });
  },

  /** The shop's products on sale, newest first, for "Same as…" (D6); `search` narrows by name, `categoryId` to one category (one page of 10: a page size the route allows). */
  shopProducts(orgId: string, search: string, signal?: AbortSignal, categoryId?: string): Promise<ShopProductsDTO> {
    const query = (search.trim() ? `&search=${encodeURIComponent(search.trim())}` : "") + (categoryId ? `&category=${encodeURIComponent(categoryId)}` : "");
    return apiRequest<ShopProductsDTO>(`/api/org/${encodeURIComponent(orgId)}/products?limit=10${query}`, { signal, retrySafe: true });
  },
};
