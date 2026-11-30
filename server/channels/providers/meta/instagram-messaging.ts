import { z } from "zod";
import { createGraphClient, type GraphClient } from "./graph-client";
import { instagramAppSecret } from "./settings";

/**
 * Instagram's messaging and comment calls (inbox-instagram D3, D4), on the Instagram API with
 * Instagram Login: the Send API for DMs and private replies, `/replies` for a public answer, and the
 * comment's own node for hiding. Every call goes through the one Graph client.
 */

const SENT = z.object({ message_id: z.string().min(1) }).passthrough();
const REPLIED = z.object({ id: z.string().min(1) }).passthrough();
/** Instagram answers `success: false` when it declined: never stored as done. */
const OK = z.object({ success: z.literal(true) }).passthrough();
const ANY = z.unknown();

/** Who a Send API message goes to: the person's scoped id, or the comment a private reply answers. */
export type InstagramRecipient = { id: string } | { comment_id: string };

export type InstagramOutgoing = { text: string } | { attachment: { type: "image"; payload: { url: string } } };

export function instagramMessaging(graph: GraphClient = createGraphClient({ appSecret: instagramAppSecret })) {
  return {
    /** A tagged message is a person's reply in days 2 to 7 (parent Q36). */
    async send(token: string, recipient: InstagramRecipient, message: InstagramOutgoing, humanAgent: boolean, connectionId: string): Promise<string> {
      const { data } = await graph.call(
        {
          host: "instagram",
          method: "POST",
          path: "/me/messages",
          step: "ig.send-message",
          token,
          body: { recipient, message, ...(humanAgent ? { messaging_type: "MESSAGE_TAG", tag: "HUMAN_AGENT" } : {}) },
          context: { connectionId, lane: "messages" },
        },
        SENT,
      );
      return data.message_id;
    },

    async replyToComment(token: string, commentId: string, text: string, connectionId: string): Promise<string> {
      const { data } = await graph.call(
        {
          host: "instagram",
          method: "POST",
          path: `/${encodeURIComponent(commentId)}/replies`,
          step: "ig.reply-comment",
          token,
          body: { message: text },
          context: { connectionId, lane: "messages" },
        },
        REPLIED,
      );
      return data.id;
    },

    /** Idempotent on Instagram's side: hiding a hidden comment changes nothing, so a lost answer is a plain failure. */
    async setHidden(token: string, commentId: string, hidden: boolean, connectionId: string): Promise<void> {
      await graph.call(
        {
          host: "instagram",
          method: "POST",
          path: `/${encodeURIComponent(commentId)}`,
          step: hidden ? "ig.hide-comment" : "ig.unhide-comment",
          token,
          query: { hide: hidden },
          mayHaveTakenEffect: false,
          context: { connectionId },
        },
        OK,
      );
    },

    /** Seen and typing: a courtesy, safe to lose. */
    async senderAction(token: string, personId: string, action: "mark_seen" | "typing_on", connectionId: string): Promise<void> {
      await graph.call(
        {
          host: "instagram",
          method: "POST",
          path: "/me/messages",
          step: `ig.${action.replace("_", "-")}`,
          token,
          body: { recipient: { id: personId }, sender_action: action },
          mayHaveTakenEffect: false,
          context: { connectionId },
        },
        ANY,
      );
    },
  };
}

export type InstagramMessaging = ReturnType<typeof instagramMessaging>;
