import { z } from "zod";
import type { MessageState } from "./inbox.types";

/** Sending from the inbox (social-selling inbox-core D6; spec R5, R9; decisions Q9, Q16). */

/** Instagram's text cap, applied to every platform (Q5). */
export const REPLY_TEXT_MAX = 1_000;
/** What a member sends waits this long, with Undo (Q16). */
export const HOLD_SECONDS = 7;
/** A send that found the account's lane busy looks again after this. */
export const BUSY_RETRY_SECONDS = 2;
/** The one automatic retry of a not-sent error waits this long, or the platform's own reset (Q9). */
export const AUTO_RETRY_SECONDS = 5;
/** First try plus the one automatic retry (Q9). */
export const MAX_AUTO_ATTEMPTS = 2;
/** An automatic reply's tries at the rate limit, its pause doubling to an hour: about eight hours in all (comment-automations R7). */
export const AUTOMATIC_RATE_LIMIT_ATTEMPTS = 16;
export const AUTOMATIC_RETRY_CAP_SECONDS = 3_600;

/** A reply as the thread shows it right after Send, Undo or Try again. */
export interface SentReplyDTO {
  id: string;
  state: MessageState;
  /** When a held reply goes, ISO; the countdown is display only, the row's state is the truth. */
  sendAfter: string | null;
}

/** What Undo puts back in the box. */
export interface UndoneReplyDTO {
  text: string;
  mediaId: string | null;
}

export const INBOX_SEND_COPY = {
  conversationNotFound: "This conversation isn't in your inbox.",
  messageNotFound: "This message isn't in your inbox.",
  platformNotReady: "Replies to this platform aren't open yet.",
  windowShut: "The platform doesn't allow a reply here right now.",
  mediaNotInLibrary: "Pick a picture from your library.",
  noPictureOnComment: "A reply to a comment can't carry a picture.",
  alreadySent: "Too late to undo: it has gone.",
  notFailed: "Only a message that wasn't sent can be tried again.",
  notAComment: "Only a comment can be answered by DM.",
  privateReplyTaken: "You've already sent a DM for this comment.",
  privateReplyClosed: "Private replies close 7 days after a comment.",
  commentNotYetHere: "This comment hasn't reached your inbox yet. Try again in a minute.",
  botPaused: "A member has replied here, so automatic replies are paused.",
  templateNotHere: "Templates can't be sent in this chat.",
  templateNotChoosable: "That template can't be sent here. Choose another.",
  templateNoRetry: "A template isn't tried again: choose it again to send it.",
} as const;

/** A template sent from the thread (inbox-whatsapp D3): queued at campaigns' door, or refused there with its reason. */
export interface TemplateReplyDTO {
  message: SentReplyDTO;
  /** Campaigns' skip or hold reason when it did not go; the bubble words it (spec R8). */
  errorCode: string | null;
}

/** A private reply as the comment thread shows it right after Send DM: the reply, and the DM it went into. */
export interface PrivateReplyDTO {
  message: SentReplyDTO;
  conversationId: string;
}

/** Why a comment's one private reply could not be queued (comment-automations D4). */
export type PrivateReplyRefusal = "not-ready" | "not-here" | "closed" | "taken";

/** A private reply queued, or the reason it was not: an automation records either as an outcome. */
export type AutomaticPrivateReply = { outcome: "queued"; reply: PrivateReplyDTO } | { outcome: PrivateReplyRefusal };

/** Reply buttons as an automatic message's row keeps them (enquiry-autoreplies D7); labels are the shop's, never the person's. */
export const replyButtons = z.array(z.object({ payload: z.string().min(1).max(200), title: z.string().min(1).max(40) })).max(13);
export type ReplyButtons = z.infer<typeof replyButtons>;
