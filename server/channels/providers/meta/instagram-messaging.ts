import { z } from "zod";
import { createGraphClient, type GraphClient } from "./graph-client";
import type { IgAccess } from "./instagram-access";
import { META_LIMITS } from "./meta-limits";

/**
 * Instagram's messaging and comment calls (inbox-instagram D3, D4), on the Instagram API with
 * Unified login (connect-instagram D6): the Send API on the account for DMs and private replies,
 * `/replies` for a public answer, and the comment's own node for hiding. Every call goes through the
 * one Graph client.
 */

const SENT = z.object({ message_id: z.string().min(1) }).passthrough();
const REPLIED = z.object({ id: z.string().min(1) }).passthrough();
/** Instagram answers `success: false` when it declined: never stored as done. */
const OK = z.object({ success: z.literal(true) }).passthrough();
const ANY = z.unknown();
/** A person's profile; either field may be missing. */
const PROFILE = z.object({ name: z.string().optional(), username: z.string().optional() }).passthrough();

const PARTY = z.object({ id: z.string().min(1) }).passthrough();
const STORY_LINK = z.object({ id: z.string().optional(), link: z.string().optional() }).passthrough();
/** One message as the Conversations API returns it; `id` is the same `mid` a webhook carries. */
const READ_MESSAGE = z
  .object({
    id: z.string().min(1),
    created_time: z.string(),
    from: PARTY,
    to: z.object({ data: z.array(PARTY) }).passthrough(),
    message: z.string().optional(),
    is_unsupported: z.boolean().optional(),
    attachments: z.object({ data: z.array(z.record(z.string(), z.unknown())) }).passthrough().optional(),
    story: z.object({ reply_to: STORY_LINK.optional(), mention: STORY_LINK.optional() }).passthrough().optional(),
    /** A shared post or reel: its address only (INTEGRATIONS.md). */
    shares: z.object({ data: z.array(z.record(z.string(), z.unknown())) }).passthrough().optional(),
  })
  .passthrough();
const CONVERSATIONS = z
  .object({
    data: z.array(
      z
        .object({
          id: z.string().min(1),
          updated_time: z.string(),
          messages: z.object({ data: z.array(READ_MESSAGE) }).passthrough().optional(),
        })
        .passthrough(),
    ),
    paging: z.object({ cursors: z.object({ after: z.string().optional() }).passthrough().optional(), next: z.string().optional() }).passthrough().optional(),
  })
  .passthrough();

export type ReadMessage = z.infer<typeof READ_MESSAGE>;
export interface ReadConversation {
  id: string;
  updatedAt: Date;
  messages: ReadMessage[];
}

const MESSAGES_PER_CONVERSATION = META_LIMITS.instagramMessagesPerConversation.value;
const CONVERSATIONS_PER_PAGE = META_LIMITS.instagramConversationsPerPage.value;

/** Who a Send API message goes to: the person's scoped id, or the comment a private reply answers. */
export type InstagramRecipient = { id: string } | { comment_id: string };

export interface InstagramQuickReply {
  content_type: "text";
  title: string;
  payload: string;
}

export type InstagramOutgoing = { text: string; quick_replies?: InstagramQuickReply[] } | { attachment: { type: "image"; payload: { url: string } } };

/** An ice breaker on the account's profile: the question shown and what its tap carries back. */
export interface InstagramIceBreaker {
  question: string;
  payload: string;
}

const at = (access: IgAccess, edge: string) => `/${encodeURIComponent(access.accountId)}/${edge}`;

export function instagramMessaging(graph: GraphClient = createGraphClient()) {
  return {
    /** A tagged message is a person's reply in days 2 to 7 (parent Q36). */
    async send(access: IgAccess, recipient: InstagramRecipient, message: InstagramOutgoing, humanAgent: boolean, connectionId: string): Promise<string> {
      const { data } = await graph.call(
        {
          host: "facebook",
          method: "POST",
          path: at(access, "messages"),
          step: "ig.send-message",
          token: access.token,
          body: { recipient, message, ...(humanAgent ? { messaging_type: "MESSAGE_TAG", tag: "HUMAN_AGENT" } : {}) },
          context: { connectionId, lane: "messages" },
        },
        SENT,
      );
      return data.message_id;
    },

    async replyToComment(access: IgAccess, commentId: string, text: string, connectionId: string): Promise<string> {
      const { data } = await graph.call(
        {
          host: "facebook",
          method: "POST",
          path: `/${encodeURIComponent(commentId)}/replies`,
          step: "ig.reply-comment",
          token: access.token,
          body: { message: text },
          context: { connectionId, lane: "messages" },
        },
        REPLIED,
      );
      return data.id;
    },

    /** Idempotent on Instagram's side: hiding a hidden comment changes nothing, so a lost answer is a plain failure. */
    async setHidden(access: IgAccess, commentId: string, hidden: boolean, connectionId: string): Promise<void> {
      await graph.call(
        {
          host: "facebook",
          method: "POST",
          path: `/${encodeURIComponent(commentId)}`,
          step: hidden ? "ig.hide-comment" : "ig.unhide-comment",
          token: access.token,
          query: { hide: hidden },
          mayHaveTakenEffect: false,
          context: { connectionId },
        },
        OK,
      );
    },

    /**
     * One page of the account's DM conversations, newest first, each with its latest messages
     * (inbox-instagram D5). `after` is the previous page's cursor; null when there is no next page.
     */
    async conversations(access: IgAccess, after: string | null, connectionId: string): Promise<{ conversations: ReadConversation[]; after: string | null }> {
      const { data } = await graph.call(
        {
          host: "facebook",
          method: "GET",
          path: at(access, "conversations"),
          step: "ig.read-conversations",
          token: access.token,
          query: {
            platform: "instagram",
            limit: CONVERSATIONS_PER_PAGE,
            fields: `updated_time,messages.limit(${MESSAGES_PER_CONVERSATION}){id,created_time,from,to,message,attachments,shares,story,is_unsupported}`,
            ...(after ? { after } : {}),
          },
          context: { connectionId },
        },
        CONVERSATIONS,
      );
      return {
        conversations: data.data.map((c) => ({ id: c.id, updatedAt: new Date(c.updated_time), messages: c.messages?.data ?? [] })),
        after: data.paging?.next ? (data.paging.cursors?.after ?? null) : null,
      };
    },

    /**
     * The profile's ice breakers (enquiry-autoreplies D7): replaced whole, or removed when there are none.
     * Setting the same list twice changes nothing, so a lost answer is a plain failure the job retries.
     */
    async setIceBreakers(access: IgAccess, items: readonly InstagramIceBreaker[], connectionId: string): Promise<void> {
      if (items.length === 0) {
        await graph.call(
          {
            host: "facebook",
            method: "DELETE",
            path: at(access, "messenger_profile"),
            step: "ig.clear-ice-breakers",
            token: access.token,
            body: { platform: "instagram", fields: ["ice_breakers"] },
            mayHaveTakenEffect: false,
            context: { connectionId },
          },
          ANY,
        );
        return;
      }
      await graph.call(
        {
          host: "facebook",
          method: "POST",
          path: at(access, "messenger_profile"),
          step: "ig.set-ice-breakers",
          token: access.token,
          body: { platform: "instagram", ice_breakers: [{ call_to_actions: items.map(({ question, payload }) => ({ question, payload })), locale: "default" }] },
          mayHaveTakenEffect: false,
          context: { connectionId },
        },
        ANY,
      );
    },

    /**
     * The person's display name and handle (inbox-core Q15): Instagram's user profile on Unified login, allowed
     * once they have messaged the account. Never the profile photo, whose link expires.
     */
    async profile(access: IgAccess, personId: string, connectionId: string): Promise<{ name: string | null; handle: string | null }> {
      const { data } = await graph.call(
        {
          host: "facebook",
          method: "GET",
          path: `/${encodeURIComponent(personId)}`,
          step: "ig.person-profile",
          token: access.token,
          query: { fields: "name,username" },
          context: { connectionId },
        },
        PROFILE,
      );
      return { name: data.name || null, handle: data.username || null };
    },

    /** Seen and typing: a courtesy, safe to lose. */
    async senderAction(access: IgAccess, personId: string, action: "mark_seen" | "typing_on", connectionId: string): Promise<void> {
      await graph.call(
        {
          host: "facebook",
          method: "POST",
          path: at(access, "messages"),
          step: `ig.${action.replace("_", "-")}`,
          token: access.token,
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
