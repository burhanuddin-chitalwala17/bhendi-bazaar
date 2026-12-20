import type { ChatDTO, ChatPageDTO } from "@server/listing/chat/chat.types";
import { adminChatApiClient } from "./adminChatApiClient";
import { chatApiClient } from "./chatApiClient";

/** The three reads a chat screen makes, bound to one product and to whoever is asking: the shop or the team (R14). */
export interface ChatSource {
  open(signal?: AbortSignal): Promise<ChatDTO>;
  before(messageId: string, signal?: AbortSignal): Promise<ChatPageDTO>;
  after(messageId: string, signal?: AbortSignal): Promise<ChatPageDTO>;
}

export function chatSource(orgId: string, productId: string, team: boolean): ChatSource {
  if (team) {
    return {
      open: (signal) => adminChatApiClient.open(productId, signal),
      before: (id, signal) => adminChatApiClient.before(productId, id, signal),
      after: (id, signal) => adminChatApiClient.after(productId, id, signal),
    };
  }
  return {
    open: (signal) => chatApiClient.open(orgId, productId, signal),
    before: (id, signal) => chatApiClient.before(orgId, productId, id, signal),
    after: (id, signal) => chatApiClient.after(orgId, productId, id, signal),
  };
}
