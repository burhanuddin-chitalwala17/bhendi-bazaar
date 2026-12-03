import { decryptSecret } from "@server/shared/crypto";
import { channelConnectionRepository } from "../channel-connection.repository";
import { CONNECTION_STATE } from "../channel-connection.types";
import {
  CONVERSATION_ACTION,
  REPLY_WINDOW,
  type ConversationAction,
  type ConversationSource,
  type OutgoingMessage,
  type ReplyWindow,
  type WindowInput,
} from "../conversation-source.types";
import { MetaError } from "../providers/meta/errors";
import { META_LIMITS } from "../providers/meta/meta-limits";
import { whatsappMessages, type ChatMessage } from "../providers/meta/whatsapp-messages";
import { SOCIAL_ERROR, SOCIAL_PLATFORM } from "../social/types";

/** WhatsApp's half of the inbox (inbox-whatsapp D2, D3): free replies inside the window, read ticks, a template after it. */

const FREE_MS = META_LIMITS.whatsappServiceWindowHours.value * 3_600_000;
const DM_ACTIONS: readonly ConversationAction[] = [CONVERSATION_ACTION.SEND_TEMPLATE];

/** Free for 24 hours after the buyer's last message; after it, or before any, only an approved template (spec R3). */
export function whatsappWindow(input: WindowInput): ReplyWindow {
  if (!input.lastInboundAt) return { state: REPLY_WINDOW.TEMPLATE_ONLY, closesAt: null };
  const closes = input.lastInboundAt.getTime() + FREE_MS;
  return closes > input.now.getTime() ? { state: REPLY_WINDOW.OPEN, closesAt: new Date(closes) } : { state: REPLY_WINDOW.TEMPLATE_ONLY, closesAt: null };
}

/** A WhatsApp person is keyed by Meta's scoped id, else the number in E.164 (Q12): a number goes as digits. */
export function recipientOf(personKey: string): ChatMessage["to"] {
  return personKey.startsWith("+") ? { phone: personKey.slice(1) } : { bsuid: personKey };
}

export function chatMessageOf(message: OutgoingMessage): ChatMessage {
  return {
    to: recipientOf(message.conversation.personKey),
    text: message.text,
    imageUrl: message.imageUrl,
    buttons: (message.buttons ?? [])
      .slice(0, META_LIMITS.whatsappReplyButtons.value)
      .map((b) => ({ id: b.payload, title: b.title.slice(0, META_LIMITS.whatsappReplyButtonTitle.value) })),
    callbackRef: message.messageId,
  };
}

async function liveAccount(connectionId: string): Promise<{ token: string; phoneId: string } | null> {
  const row = await channelConnectionRepository.secretsById(connectionId);
  if (!row || row.state !== CONNECTION_STATE.CONNECTED || !row.accessToken) return null;
  const connection = await channelConnectionRepository.byId(connectionId);
  return connection?.externalPhoneId ? { token: decryptSecret(row.accessToken), phoneId: connection.externalPhoneId } : null;
}

export function whatsappConversationSource(
  deps: { messages?: ReturnType<typeof whatsappMessages>; accountFor?: (connectionId: string) => Promise<{ token: string; phoneId: string } | null> } = {},
): ConversationSource {
  const messages = deps.messages ?? whatsappMessages();
  const accountFor = deps.accountFor ?? liveAccount;

  /** No token or number is a lost connection: nothing was called. */
  async function account(connectionId: string, step: string) {
    const found = await accountFor(connectionId);
    if (!found) throw new MetaError(SOCIAL_ERROR.AUTH, step);
    return found;
  }

  return {
    platform: SOCIAL_PLATFORM.WHATSAPP,
    window: whatsappWindow,

    async send(message) {
      // WhatsApp has no comment threads; a template goes through campaigns' door, never here (D3).
      if (message.conversation.kind !== "DM" || (!message.text && !message.imageUrl)) throw new MetaError(SOCIAL_ERROR.REFUSED, "wa.send-message");
      const { token, phoneId } = await account(message.conversation.connectionId, "wa.send-message");
      return messages.send(token, phoneId, chatMessageOf(message));
    },

    async markRead(conversation, lastPlatformMessageId) {
      const { token, phoneId } = await account(conversation.connectionId, "wa.mark-read");
      await messages.markRead(token, phoneId, lastPlatformMessageId, false);
    },

    // Meta shows "typing…" only alongside a read of a named message, which this call does not carry.
    async typing() {},

    // A message's file is downloaded and kept in unit 3 (D5); until then it is not fetched.
    async fetchMedia() {
      throw new MetaError(SOCIAL_ERROR.REFUSED, "wa.fetch-media");
    },

    actions: (kind) => (kind === "DM" ? DM_ACTIONS : []),
  };
}
