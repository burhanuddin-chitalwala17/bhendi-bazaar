import type { ChatDTO, ChatPageDTO, ChatSetInput, ChatSetResult, ChatUndoInput, ChatUndoResult } from "@server/listing/chat/chat.types";
import { adminChatApiClient } from "./adminChatApiClient";
import { chatApiClient } from "./chatApiClient";

/** The three reads a chat screen makes, bound to one product and to whoever is asking: the shop or the team (R14). */
export interface ChatSource {
  /** `fresh`: the chat of a product this screen just made, which opens with the new product's first line. */
  open(signal?: AbortSignal, fresh?: boolean): Promise<ChatDTO>;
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
    open: (signal, fresh) => chatApiClient.open(orgId, productId, signal, fresh),
    before: (id, signal) => chatApiClient.before(orgId, productId, id, signal),
    after: (id, signal) => chatApiClient.after(orgId, productId, id, signal),
  };
}

/** The two writes a card makes, bound to one product: the shop's, or the team's with the reason the shop will read (R14). */
export interface ChatWriter {
  saveSet(set: ChatSetInput): Promise<ChatSetResult>;
  undo(undo: ChatUndoInput): Promise<ChatUndoResult>;
}

export function chatWriter(orgId: string, productId: string, team: boolean, reason: () => string): ChatWriter {
  if (team) {
    return {
      saveSet: (set) => adminChatApiClient.saveSet(productId, { ...set, reason: reason().trim() }),
      undo: (undo) => adminChatApiClient.undo(productId, { ...undo, reason: reason().trim() }),
    };
  }
  return { saveSet: (set) => chatApiClient.saveSet(orgId, productId, set), undo: (undo) => chatApiClient.undo(orgId, productId, undo) };
}
