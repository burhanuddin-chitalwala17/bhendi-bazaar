import type { SocialError, SocialPlatform } from "./social/types";

/** Our words for a platform's failures, as the inbox reads them off a `SendOutcome`. */
export { SOCIAL_ERROR } from "./social/types";

/**
 * The `ConversationSource` port (social-selling inbox-core D7): what the platform-neutral inbox asks
 * of a platform. inbox-instagram and inbox-whatsapp implement it inside channels, where the token
 * lives; the inbox reaches it only through `conversation-source.service`.
 */

/** What the platform allows a member to send now (D3, Q7). The reply box renders from it; a send re-checks it. */
export const REPLY_WINDOW = {
  /** Reply freely. */
  OPEN: "open",
  /** Only a person may reply, sent tagged (Instagram's human agent, up to day 7; parent Q36). */
  HUMAN_AGENT: "human_agent",
  /** Only an approved, paid template restarts the chat (WhatsApp after 24 hours; parent Q37). */
  TEMPLATE_ONLY: "template_only",
  /** Nothing may be sent until the person writes again. */
  SHUT: "shut",
} as const;
export type ReplyWindowState = (typeof REPLY_WINDOW)[keyof typeof REPLY_WINDOW];

export interface ReplyWindow {
  state: ReplyWindowState;
  /** When the current state ends, if it ends. */
  closesAt: Date | null;
}

/** A free reply (text or picture) goes only in these; a template has its own path. */
export const FREE_REPLY_WINDOWS: readonly ReplyWindowState[] = [REPLY_WINDOW.OPEN, REPLY_WINDOW.HUMAN_AGENT];

/** What a thread's ⋯ may offer, as each platform declares (R7). */
export const CONVERSATION_ACTION = {
  HIDE_COMMENT: "hide_comment",
  UNHIDE_COMMENT: "unhide_comment",
  PRIVATE_REPLY: "private_reply",
  SEND_TEMPLATE: "send_template",
} as const;
export type ConversationAction = (typeof CONVERSATION_ACTION)[keyof typeof CONVERSATION_ACTION];

/** What a platform's tab says about the account above its list (inbox-instagram D6, ux journey 5). */
export const INBOX_TAB_NOTE = {
  /** The shop turned off access to messages in the platform's settings: replies from here fail until it is back. */
  MESSAGES_OFF: "messages_off",
} as const;
export type InboxTabNote = (typeof INBOX_TAB_NOTE)[keyof typeof INBOX_TAB_NOTE];

/** The thread a call is about, in the inbox's own words (inbox-core D1). */
export interface ConversationRef {
  connectionId: string;
  kind: "DM" | "COMMENT";
  /** The platform's id for the person, scoped to the shop. */
  personKey: string;
  /** `dm:<personKey>` or `comment:<top comment id>`. */
  threadKey: string;
  postRef: string | null;
}

export interface OutgoingMessage {
  /** Our row id: WhatsApp carries it back on the status (ADR-0090), which settles an uncertain send. */
  messageId: string;
  conversation: ConversationRef;
  text: string | null;
  /** A public address of a picture from the shop's library. */
  imageUrl: string | null;
  /** The window the send was checked against; a human-agent reply goes tagged. */
  window: ReplyWindowState;
  /** A private reply (inbox-instagram D3): the comment it answers, which addresses the DM instead of the person's id. */
  privateReplyTo: string | null;
  /** Reply buttons under the text (enquiry-autoreplies D7); each source draws them its own way, within its limits. */
  buttons?: readonly ReplyButton[];
}

/** A button the person can tap: its label, and what comes back as the message's `buttonPayload`. */
export interface ReplyButton {
  payload: string;
  title: string;
}

export interface WindowInput {
  kind: ConversationRef["kind"];
  lastInboundAt: Date | null;
  now: Date;
}

/**
 * One platform's conversations. A failed call throws `MetaError` (its `SOCIAL_ERROR` code) and a
 * call that may have taken effect throws it as `UNCERTAIN` (ADR-0090); the service turns either into
 * a `SendOutcome`, so the inbox never sees a platform's error.
 */
export interface ConversationSource {
  platform: SocialPlatform;
  window(input: WindowInput): ReplyWindow;
  send(message: OutgoingMessage): Promise<{ platformMessageId: string }>;
  markRead(conversation: ConversationRef, lastPlatformMessageId: string): Promise<void>;
  typing(conversation: ConversationRef): Promise<void>;
  fetchMedia(connectionId: string, attachmentRef: string): Promise<{ bytes: Buffer; mimeType: string | null }>;
  actions(kind: ConversationRef["kind"]): readonly ConversationAction[];
  /** Hides or shows a comment on the platform (inbox-instagram D4); only a platform that declares the action has it. */
  setCommentHidden?(connectionId: string, commentId: string, hidden: boolean): Promise<void>;
  /** When a private reply to a comment made at `commentAt` stops being allowed; a platform that declares the action has it. */
  privateReplyClosesAt?(commentAt: Date): Date;
  /** Our product behind each id a buyer's cart names (inbox-whatsapp D4); a platform with carts has it. */
  catalogueProducts?(connectionId: string, retailerIds: readonly string[]): Promise<Map<string, string>>;
  /** Questions shown before a person's first message (Instagram's ice breakers, enquiry-autoreplies D7); empty clears them. */
  setStarterQuestions?(connectionId: string, items: readonly ReplyButton[]): Promise<void>;
  /** The person's name and handle, for a platform whose messages do not carry them (Instagram; inbox-instagram Q16). */
  personProfile?(connectionId: string, personKey: string): Promise<PersonProfile>;
}

export interface PersonProfile {
  name: string | null;
  handle: string | null;
}

/** What a profile lookup came to: the names, none to be had, or ask again later (the platform did not answer). */
export type ProfileOutcome = ({ outcome: "found" } & PersonProfile) | { outcome: "none" } | { outcome: "later" };

/** What came of a hide or unhide: done, or the platform's reason in our words. */
export type ActionOutcome = { outcome: "done" } | { outcome: "failed"; error: SocialError };

/** What came of a send, in words the inbox's state machine takes (A-D8). */
export type SendOutcome =
  | { outcome: "sent"; platformMessageId: string }
  /** Another send holds the account's messages lane: nothing was called; try again shortly. */
  | { outcome: "busy" }
  /** The platform said it did not send. `retryAfterSeconds` when it named a reset. */
  | { outcome: "not-sent"; error: SocialError; retryAfterSeconds: number | null }
  /** It may have gone: never retried blind (ADR-0090). */
  | { outcome: "uncertain" };
