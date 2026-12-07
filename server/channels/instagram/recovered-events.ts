import type { ReadConversation, ReadMessage } from "../providers/meta/instagram-messaging";
import { instagramMessageKey } from "../providers/meta/webhook-split";

/**
 * A message the Conversations API returned, in the shape a `messaging` webhook carries it, keyed as
 * the webhook would be (inbox-instagram D5): the drain and its translator take it as they take any
 * other, and a message both paths brought is stored once (spec A6). Pure.
 */

export interface RecoveredEvent {
  field: "messaging.message";
  occurredAt: Date;
  dedupeKey: string;
  payload: Record<string, unknown>;
}

/** The API's attachment, as the webhook's `{ type, payload: { url } }`; a kind it does not name shows as unsupported. */
function attachmentOf(entry: Record<string, unknown>): { type: string; payload: { url?: string } } {
  const url = (key: string) => {
    const value = entry[key];
    const inner = value && typeof value === "object" ? (value as Record<string, unknown>).url : undefined;
    return typeof inner === "string" ? inner : undefined;
  };
  if (url("image_data")) return { type: "image", payload: { url: url("image_data") } };
  if (url("video_data")) return { type: "video", payload: { url: url("video_data") } };
  if (typeof entry.file_url === "string") return { type: "file", payload: { url: entry.file_url } };
  if (typeof entry.link === "string") return { type: "share", payload: { url: entry.link } };
  return { type: "unsupported", payload: {} };
}

/** Instagram's ids are base64 with `Z` written `ZA` and `=` written `ZD`. Null: not one we can read back exactly. */
const unescapeId = (id: string): string | null => {
  if (!/^[A-Za-z0-9]+$/.test(id)) return null;
  const text = Buffer.from(id.replace(/Z([AD])/g, (_, c: string) => (c === "A" ? "Z" : "=")), "base64").toString("latin1");
  return escapeId(text) === id ? text : null;
};
const escapeId = (text: string): string | null => {
  const base64 = Buffer.from(text, "latin1").toString("base64");
  return /[+/]/.test(base64) ? null : base64.replace(/Z/g, "ZA").replace(/=/g, "ZD");
};

const REREAD_PREFIX = "new_ig_dm_item:";

/**
 * The Conversations API names a message `new_ig_dm_item:…` where its webhook said `ig_dm_item:…`: one message, two ids.
 * Answered in the webhook's form, so both paths dedupe on one key and match the same row.
 */
export function webhookMid(id: string): string {
  const text = unescapeId(id);
  if (!text?.startsWith(REREAD_PREFIX)) return id;
  return escapeId(text.slice("new_".length)) ?? id;
}

function messageOf(read: ReadMessage, echo: boolean): Record<string, unknown> {
  const message: Record<string, unknown> = { mid: webhookMid(read.id) };
  if (echo) message.is_echo = true;
  if (read.message) message.text = read.message;
  if (read.is_unsupported) message.is_unsupported = true;
  const reply = read.story?.reply_to;
  const mention = read.story?.mention;
  if (reply) message.reply_to = { story: { id: reply.id, url: reply.link } };
  else if (mention) message.attachments = [{ type: "story_mention", payload: { url: mention.link } }];
  else if (read.attachments?.data.length) message.attachments = read.attachments.data.map(attachmentOf);
  else if (read.shares?.data.length) message.attachments = read.shares.data.map(attachmentOf);
  // Neither words nor anything attached: something the read cannot show, never an empty bubble.
  else if (!read.message) message.is_unsupported = true;
  return message;
}

/**
 * Every message in the conversations written since `since`, for the account `accountId` (the
 * webhook's `entry.id`). Older messages in a conversation that moved were the webhook's or an earlier read's.
 */
export function recoveredEvents(accountId: string, conversations: readonly ReadConversation[], since: Date): RecoveredEvent[] {
  const events: RecoveredEvent[] = [];
  for (const conversation of conversations) {
    for (const read of conversation.messages) {
      const occurredAt = new Date(read.created_time);
      if (Number.isNaN(occurredAt.getTime()) || occurredAt < since) continue;
      const echo = read.from.id === accountId;
      const recipient = read.to.data[0]?.id;
      if (!recipient) continue;
      events.push({
        field: "messaging.message",
        occurredAt,
        dedupeKey: instagramMessageKey(accountId, webhookMid(read.id)),
        payload: {
          sender: { id: read.from.id },
          recipient: { id: recipient },
          timestamp: occurredAt.getTime(),
          message: messageOf(read, echo),
        },
      });
    }
  }
  return events;
}
