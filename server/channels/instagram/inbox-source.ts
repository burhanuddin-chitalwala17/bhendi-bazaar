import { decryptSecret } from "@server/shared/crypto";
import { OUTBOUND_TIMEOUT_MS } from "@server/shared/deadline";
import { channelConnectionRepository } from "../channel-connection.repository";
import { CONNECTION_STATE } from "../channel-connection.types";
import {
  CONVERSATION_ACTION,
  REPLY_WINDOW,
  type ConversationAction,
  type ConversationRef,
  type ConversationSource,
  type OutgoingMessage,
  type ReplyButton,
  type ReplyWindow,
  type WindowInput,
} from "../conversation-source.types";
import { MetaError } from "../providers/meta/errors";
import { createGraphClient, type GraphClient } from "../providers/meta/graph-client";
import { instagramMessaging, type InstagramOutgoing, type InstagramQuickReply } from "../providers/meta/instagram-messaging";
import { META_LIMITS } from "../providers/meta/meta-limits";
import { instagramAppSecret } from "../providers/meta/settings";
import { SOCIAL_ERROR, SOCIAL_PLATFORM } from "../social/types";

/** Instagram's half of the inbox (inbox-instagram D3, D4): DMs, public and private comment replies, hiding. */

const HOUR_MS = 3_600_000;
const FREE_MS = META_LIMITS.instagramFreeReplyHours.value * HOUR_MS;
const HUMAN_AGENT_MS = META_LIMITS.instagramHumanAgentDays.value * 24 * HOUR_MS;
const PRIVATE_REPLY_MS = META_LIMITS.instagramPrivateReplyDays.value * 24 * HOUR_MS;
/** Instagram's largest DM attachment is 25 MB; anything bigger is not a file it sent. */
const MEDIA_MAX_BYTES = 25 * 1024 * 1024;
/** Where Instagram serves a DM's file; a stored address anywhere else is not fetched. */
const MEDIA_HOSTS = ["cdninstagram.com", "fbcdn.net", "fbsbx.com"];

const COMMENT_ACTIONS: readonly ConversationAction[] = [
  CONVERSATION_ACTION.HIDE_COMMENT,
  CONVERSATION_ACTION.UNHIDE_COMMENT,
  CONVERSATION_ACTION.PRIVATE_REPLY,
];

/**
 * A DM is free for 24 hours after the person's last message, a person's alone to day 7, then shut
 * (spec R3). A public comment reply has no window; the private reply's 7 days are the inbox's check.
 */
export function instagramWindow(input: WindowInput): ReplyWindow {
  if (input.kind === "COMMENT") return { state: REPLY_WINDOW.OPEN, closesAt: null };
  if (!input.lastInboundAt) return { state: REPLY_WINDOW.SHUT, closesAt: null };
  const since = input.lastInboundAt.getTime();
  const age = input.now.getTime() - since;
  if (age < FREE_MS) return { state: REPLY_WINDOW.OPEN, closesAt: new Date(since + FREE_MS) };
  if (age < HUMAN_AGENT_MS) return { state: REPLY_WINDOW.HUMAN_AGENT, closesAt: new Date(since + HUMAN_AGENT_MS) };
  return { state: REPLY_WINDOW.SHUT, closesAt: null };
}

/** The top comment a comment thread is keyed on (inbox-core D1). */
const INSTAGRAM_ICE_BREAKERS_MAX = META_LIMITS.instagramIceBreakers.value;

/** Buttons as Instagram's quick replies, within its count and label limits; none is no field at all. */
function quickReplies(buttons: readonly ReplyButton[] | undefined): { quick_replies?: InstagramQuickReply[] } {
  if (!buttons?.length) return {};
  return {
    quick_replies: buttons.slice(0, META_LIMITS.instagramQuickReplies.value).map(({ title, payload }) => ({
      content_type: "text",
      title: title.slice(0, META_LIMITS.instagramQuickReplyTitle.value),
      payload,
    })),
  };
}

const topCommentOf = (ref: ConversationRef) => ref.threadKey.replace(/^comment:/, "");

async function liveToken(connectionId: string): Promise<string | null> {
  const row = await channelConnectionRepository.secretsById(connectionId);
  if (!row || row.state !== CONNECTION_STATE.CONNECTED || !row.accessToken) return null;
  return decryptSecret(row.accessToken);
}

/** A file Instagram may have sent us: https on its own CDN, exact host or a dot-prefixed suffix. */
export function allowedMedia(ref: string): URL | null {
  try {
    const url = new URL(ref);
    if (url.protocol !== "https:") return null;
    return MEDIA_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`)) ? url : null;
  } catch {
    return null;
  }
}

/** The body, refused past the cap whether or not it said its length. */
async function capped(response: Response): Promise<Buffer> {
  if (Number(response.headers.get("content-length") ?? 0) > MEDIA_MAX_BYTES) throw new MetaError(SOCIAL_ERROR.REFUSED, "ig.fetch-media");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MEDIA_MAX_BYTES) {
      await reader.cancel();
      throw new MetaError(SOCIAL_ERROR.REFUSED, "ig.fetch-media");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export function instagramConversationSource(
  deps: {
    graph?: GraphClient;
    tokenFor?: (connectionId: string) => Promise<string | null>;
    fetchFile?: (url: URL, init: RequestInit) => Promise<Response>;
    /** Meta refused a DM because the shop turned message access off (D6): the card and the tab say so. */
    messagesRefused?: (connectionId: string) => Promise<unknown>;
  } = {},
): ConversationSource {
  const messaging = instagramMessaging(deps.graph ?? createGraphClient({ appSecret: instagramAppSecret }));
  const tokenFor = deps.tokenFor ?? liveToken;
  const messagesRefused = deps.messagesRefused ?? ((connectionId: string) => channelConnectionRepository.markMessagesOff(connectionId, new Date()));
  const fetchFile =
    deps.fetchFile ?? ((url: URL, init: RequestInit) => fetch(url, { ...init, signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS.transfer) }));

  /** No token is a lost connection: nothing was called. */
  async function token(connectionId: string, step: string): Promise<string> {
    const found = await tokenFor(connectionId);
    if (!found) throw new MetaError(SOCIAL_ERROR.AUTH, step);
    return found;
  }

  return {
    platform: SOCIAL_PLATFORM.INSTAGRAM,
    window: instagramWindow,

    async send(message: OutgoingMessage) {
      const { conversation } = message;
      const outgoing: InstagramOutgoing | null = message.imageUrl
        ? { attachment: { type: "image", payload: { url: message.imageUrl } } }
        : message.text
          ? { text: message.text, ...quickReplies(message.buttons) }
          : null;
      if (!outgoing) throw new MetaError(SOCIAL_ERROR.REFUSED, "ig.send-empty");

      if (conversation.kind === "COMMENT" && !message.privateReplyTo) {
        // A comment takes words only.
        if (message.imageUrl || !message.text) throw new MetaError(SOCIAL_ERROR.REFUSED, "ig.reply-comment");
        const access = await token(conversation.connectionId, "ig.reply-comment");
        return { platformMessageId: await messaging.replyToComment(access, topCommentOf(conversation), message.text, conversation.connectionId) };
      }

      const access = await token(conversation.connectionId, "ig.send-message");
      const recipient = message.privateReplyTo ? { comment_id: message.privateReplyTo } : { id: conversation.personKey };
      const humanAgent = !message.privateReplyTo && message.window === REPLY_WINDOW.HUMAN_AGENT;
      try {
        return { platformMessageId: await messaging.send(access, recipient, outgoing, humanAgent, conversation.connectionId) };
      } catch (error) {
        // Only the Send API needs message access; a public comment reply refused is about that comment.
        if (error instanceof MetaError && error.code === SOCIAL_ERROR.PERMISSION) {
          // The send's own answer matters more than the card's note: a failed mark is logged, never thrown in its place.
          await Promise.resolve()
            .then(() => messagesRefused(conversation.connectionId))
            .catch(() =>
            console.error(JSON.stringify({ scope: "channels.ig-messages-off", connectionId: conversation.connectionId, error: "mark-failed" })),
          );
        }
        throw error;
      }
    },

    async setStarterQuestions(connectionId, items) {
      const access = await token(connectionId, "ig.set-ice-breakers");
      await messaging.setIceBreakers(access, items.slice(0, INSTAGRAM_ICE_BREAKERS_MAX).map(({ title, payload }) => ({ question: title, payload })), connectionId);
    },

    async markRead(conversation) {
      if (conversation.kind !== "DM") return;
      await messaging.senderAction(await token(conversation.connectionId, "ig.mark-seen"), conversation.personKey, "mark_seen", conversation.connectionId);
    },

    async typing(conversation) {
      if (conversation.kind !== "DM") return;
      await messaging.senderAction(await token(conversation.connectionId, "ig.typing-on"), conversation.personKey, "typing_on", conversation.connectionId);
    },

    /** Instagram's file addresses are signed CDN links: fetched by the server, never by a browser. */
    async fetchMedia(_connectionId, attachmentRef) {
      const url = allowedMedia(attachmentRef);
      if (!url) throw new MetaError(SOCIAL_ERROR.REFUSED, "ig.fetch-media");
      let response: Response;
      try {
        response = await fetchFile(url, { cache: "no-store", redirect: "error" });
      } catch {
        throw new MetaError(SOCIAL_ERROR.UNAVAILABLE, "ig.fetch-media");
      }
      // An expired story or link answers 403/404: the label stays, the picture does not (Q11).
      if (!response.ok) throw new MetaError(response.status >= 500 ? SOCIAL_ERROR.UNAVAILABLE : SOCIAL_ERROR.REFUSED, "ig.fetch-media");
      return { bytes: await capped(response), mimeType: response.headers.get("content-type") };
    },

    actions: (kind) => (kind === "COMMENT" ? COMMENT_ACTIONS : []),

    privateReplyClosesAt: (commentAt) => new Date(commentAt.getTime() + PRIVATE_REPLY_MS),

    async setCommentHidden(connectionId, commentId, hidden) {
      await messaging.setHidden(await token(connectionId, "ig.hide-comment"), commentId, hidden, connectionId);
    },
  };
}
