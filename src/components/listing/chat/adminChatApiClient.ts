import { apiRequest } from "@/lib/api-client";
import type { ChatDTO, ChatPageDTO, ChatSetInput, ChatSetResult, ChatUndoInput, ChatUndoResult, CopyPreviewDTO } from "@server/listing/chat/chat.types";

const base = (productId: string) => `/api/admin/products/${encodeURIComponent(productId)}/chat`;

/** The team's twin of `chatApiClient` (listing-chat D12, R14): the same shapes, for the product's own shop. */
export const adminChatApiClient = {
  open(productId: string, signal?: AbortSignal): Promise<ChatDTO> {
    return apiRequest<ChatDTO>(base(productId), { signal });
  },

  before(productId: string, messageId: string, signal?: AbortSignal): Promise<ChatPageDTO> {
    return apiRequest<ChatPageDTO>(`${base(productId)}?before=${encodeURIComponent(messageId)}`, { signal });
  },

  after(productId: string, messageId: string, signal?: AbortSignal): Promise<ChatPageDTO> {
    return apiRequest<ChatPageDTO>(`${base(productId)}?after=${encodeURIComponent(messageId)}`, { signal });
  },

  /** The team's set, with the reason the shop will read. */
  saveSet(productId: string, set: ChatSetInput & { reason: string }): Promise<ChatSetResult> {
    return apiRequest<ChatSetResult>(`${base(productId)}/sets`, { method: "POST", body: set });
  },

  undo(productId: string, undo: ChatUndoInput & { reason: string }): Promise<ChatUndoResult> {
    return apiRequest<ChatUndoResult>(`${base(productId)}/undo`, { method: "POST", body: undo });
  },

  copyPreview(productId: string, fromProductId: string, signal?: AbortSignal): Promise<CopyPreviewDTO> {
    return apiRequest<CopyPreviewDTO>(`${base(productId)}/copy-preview?from=${encodeURIComponent(fromProductId)}`, { signal });
  },
};
