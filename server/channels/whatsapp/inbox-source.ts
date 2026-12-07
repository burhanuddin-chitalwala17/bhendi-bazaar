import { decryptSecret } from "@server/shared/crypto";
import { OUTBOUND_TIMEOUT_MS } from "@server/shared/deadline";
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
import { cappedBody } from "../providers/meta/media-download";
import { META_LIMITS } from "../providers/meta/meta-limits";
import { whatsappMessages, type ChatMessage } from "../providers/meta/whatsapp-messages";
import { SOCIAL_ERROR, SOCIAL_PLATFORM } from "../social/types";
import { catalogueRepository } from "../whatsapp-catalogue/catalogue.repository";

/** WhatsApp's half of the inbox (inbox-whatsapp D2, D3): free replies inside the window, read ticks, a template after it. */

const FREE_MS = META_LIMITS.whatsappServiceWindowHours.value * 3_600_000;
const DM_ACTIONS: readonly ConversationAction[] = [CONVERSATION_ACTION.SEND_TEMPLATE];
const MEDIA_MAX_BYTES = META_LIMITS.whatsappMediaMaxBytes.value;

/** Meta's file address: https on its own download host only, since the number's token goes with the request. */
export function allowedWhatsAppMedia(ref: string): URL | null {
  try {
    const url = new URL(ref);
    return url.protocol === "https:" && (url.hostname === "fbsbx.com" || url.hostname.endsWith(".fbsbx.com")) ? url : null;
  } catch {
    return null;
  }
}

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
  deps: {
    messages?: ReturnType<typeof whatsappMessages>;
    accountFor?: (connectionId: string) => Promise<{ token: string; phoneId: string } | null>;
    fetchFile?: (url: URL, init: RequestInit) => Promise<Response>;
    productsFor?: (connectionId: string, retailerIds: readonly string[]) => Promise<Map<string, string>>;
  } = {},
): ConversationSource {
  const messages = deps.messages ?? whatsappMessages();
  const accountFor = deps.accountFor ?? liveAccount;
  const fetchFile =
    deps.fetchFile ?? ((url: URL, init: RequestInit) => fetch(url, { ...init, signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS.transfer) }));
  const productsFor = deps.productsFor ?? ((connectionId, retailerIds) => catalogueRepository.productsFor(connectionId, retailerIds));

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

    /**
     * A message's file by its media id (D5, Q14): Meta answers an address good for minutes, so it is asked
     * afresh on every open and the bytes pass through us; the browser never sees Meta's address.
     */
    async fetchMedia(connectionId, attachmentRef) {
      const { token } = await account(connectionId, "wa.fetch-media");
      const media = await messages.media(token, attachmentRef);
      const url = allowedWhatsAppMedia(media.url);
      if (!url || (media.size ?? 0) > MEDIA_MAX_BYTES) throw new MetaError(SOCIAL_ERROR.REFUSED, "wa.fetch-media");
      let response: Response;
      try {
        response = await fetchFile(url, { cache: "no-store", redirect: "error", headers: { Authorization: `Bearer ${token}` } });
      } catch {
        throw new MetaError(SOCIAL_ERROR.UNAVAILABLE, "wa.fetch-media");
      }
      if (!response.ok) throw new MetaError(response.status >= 500 ? SOCIAL_ERROR.UNAVAILABLE : SOCIAL_ERROR.REFUSED, "wa.fetch-media");
      return { bytes: await cappedBody(response, MEDIA_MAX_BYTES, "wa.fetch-media"), mimeType: media.mimeType ?? response.headers.get("content-type") };
    },

    catalogueProducts: (connectionId, retailerIds) => productsFor(connectionId, retailerIds),

    actions: (kind) => (kind === "DM" ? DM_ACTIONS : []),
  };
}
