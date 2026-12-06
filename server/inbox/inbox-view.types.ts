import type { ConversationAction, InboxTabNote } from "@server/channels/conversation-source.types";
import type { FactPlatform } from "@server/shared/social-events/facts";
import type { ShopBuyerOrderDTO } from "@server/checkout/order.types";
import type { ChatConsentDTO } from "@server/audience/consent.types";
import { REPLY_WINDOW } from "@server/channels/conversation-source.types";
import type { ConversationKind, InboxMessageKind, MessageAuthor, MessageDirection, MessageState, ProductContext } from "./inbox.types";

/** What the inbox's screens read (inbox-core unit 2: D4, D8, D11). Bodies arrive opened; a sealed column never leaves. */

/** The list's filters (R4a); none is every conversation in the tab. */
export const INBOX_FILTER = {
  NEEDS_YOU: "needs-you",
  UNREAD: "unread",
  AUTO: "auto",
} as const;
export type InboxFilter = (typeof INBOX_FILTER)[keyof typeof INBOX_FILTER];

/** A tab is a platform a fact can come from (`FACT_PLATFORMS`). */
export type InboxPlatform = FactPlatform;

/** Rows per page (ux: "Infinite scroll, 30 at a time"). */
export const INBOX_PAGE = 30;
/** Messages per page of a thread, older ones loading on scroll up. */
export const THREAD_PAGE = 50;
/** Changes answered per poll; a fuller backlog is drained by the next. */
export const CHANGES_PAGE = 200;

export interface ConversationRowDTO {
  id: string;
  platform: InboxPlatform;
  kind: ConversationKind;
  personName: string | null;
  personHandle: string | null;
  personPhone: string | null;
  postRef: string | null;
  lastMessageAt: string;
  lastMessageKind: InboxMessageKind | null;
  /** Whether the newest message came from the person: the shop's own reply is not news to the list. */
  lastMessageInbound: boolean;
  /** The last message's first line, opened; null when the row names it by kind or it would not open. */
  preview: string | null;
  unread: boolean;
  needsYou: boolean;
  needsYouReason: string | null;
  autoAnswered: boolean;
  changeSeq: string;
}

export interface ConversationPageDTO {
  rows: ConversationRowDTO[];
  /** Pass back as `cursor` for the next page; null at the end. */
  next: string | null;
  /** What the tab says above its list (`INBOX_TAB_NOTE`; inbox-instagram D6). */
  notes: InboxTabNote[];
}

/** A shared place: its sealed body is JSON, not words (inbox-whatsapp Q12). */
export interface LocationDTO {
  place: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface MessageDTO {
  id: string;
  direction: MessageDirection;
  author: MessageAuthor;
  memberId: string | null;
  kind: InboxMessageKind;
  label: string | null;
  /** Opened text; null for a message with none, or one that would not open. */
  body: string | null;
  /** A LOCATION message's point, parsed from its body (whose `body` is then null). */
  location: LocationDTO | null;
  hasAttachment: boolean;
  refersTo: string | null;
  state: MessageState | null;
  errorCode: string | null;
  /** When a held reply goes (Q16), ISO; null for any other state. The countdown is display only. */
  sendAfter: string | null;
  sentAt: string;
  changeSeq: string;
  /** A comment the shop hid on the platform: greyed, with Unhide (inbox-instagram D4). */
  hidden: boolean;
}

/** A comment thread's one private reply (inbox-instagram D3): sent, where it went, and until when one may go. */
export interface PrivateReplyStateDTO {
  sentAt: string | null;
  /** The DM it went into ("Answered by DM ›"). */
  conversationId: string | null;
  /** When Private DM closes, seven days after the comment; null when the platform has none. */
  closesAt: string | null;
}

/**
 * What the reply box says now (R6, Q7): the platform's window, or that the account is not connected,
 * or that this platform's inbox cannot send yet. The server checks again at Send.
 */
export const REPLY_BOX = {
  ...REPLY_WINDOW,
  DISCONNECTED: "disconnected",
  NOT_READY: "not_ready",
} as const;
export type ReplyBoxState = (typeof REPLY_BOX)[keyof typeof REPLY_BOX];

export interface ReplyBoxDTO {
  state: ReplyBoxState;
  /** When the present state ends (a person's reply up to day 7), ISO; null when it does not. */
  closesAt: string | null;
  /** When free replies ended, for "Free replies ended 26 h ago"; null unless they have. */
  freeEndedAt: string | null;
}

/** A social platform the shop has connected at some time: a tab of the inbox (R1). */
export interface InboxTabDTO {
  platform: InboxPlatform;
  connected: boolean;
  /** The shop's @username on the platform, without the @ (Q28); null where it has none or none is known. */
  handle: string | null;
}

export interface ThreadDTO {
  conversation: ConversationRowDTO & {
    reply: ReplyBoxDTO;
    lastInboundAt: string | null;
    /** What the thread's ⋯ may offer, as the platform declares (inbox-core R7). */
    actions: ConversationAction[];
    /** Null for a DM. */
    privateReply: PrivateReplyStateDTO | null;
  };
  /** Oldest first, the newest page. */
  messages: MessageDTO[];
  /** Pass back as `before` for older messages; null when the thread starts here. */
  older: string | null;
}

/** A product the chat is about (product-answers D1), as the details panel lists it. */
export interface DetailsProductDTO {
  id: string;
  name: string;
  archived: boolean;
}

/**
 * The thread's details panel beyond the person (inbox-core ux "Details panel"; Q28): the products the chat
 * is tied to, and the buyer's recent orders from the shop, matched by the number they wrote from.
 */
export interface ConversationDetailsDTO {
  products: DetailsProductDTO[];
  orders: ShopBuyerOrderDTO[];
  /** The buyer's offers state with the shop (Q30); null on a thread that sends no template, where consent decides nothing. */
  consent: ChatConsentDTO | null;
}

/** The shop's post a comment thread opens with (Q29): social's `PlatformPostDTO`, as the inbox shows it. */
export interface ThreadPostDTO {
  postId: string;
  /** The first picture still in the library (a video's poster), as stored; null when none is. */
  picture: string | null;
  /** The caption's first line with words in it, cut short. */
  excerpt: string;
  publishedAt: string | null;
  permalink: string | null;
}

export interface PlatformCountsDTO {
  platform: InboxPlatform;
  needsYou: number;
  unread: number;
}

export interface InboxCountsDTO {
  /** The menu's count: conversations that need the shop, Needs you or Unread (decisions Q24). */
  menu: number;
  platforms: PlatformCountsDTO[];
}

export interface InboxChangesDTO {
  conversations: ConversationRowDTO[];
  /** The open thread's new or changed messages, when one was named. */
  messages: MessageDTO[];
  /** Cursors to pass back next time; unchanged when nothing changed. */
  after: string;
  messagesAfter: string | null;
}

/** What automatic replies know of a person's message and its chat (enquiry-autoreplies D2): flags and counts, never a body. */
export interface AutomaticReplyContext {
  conversationId: string;
  isDm: boolean;
  /** No earlier message from the person in this chat. */
  firstFromPerson: boolean;
  botPausedUntil: Date | null;
  needsYou: boolean;
  /** What the platform calls the person, for a greeting's `{name}`. */
  personName: string | null;
  /** Automatic replies in this chat since the hour asked about. */
  automaticSince: number;
  /** What the chat is about, as last set (product-answers D1); null when nothing concrete named a product. */
  productContext: ProductContext | null;
}

/**
 * A comment an automation answered, as its activity shows it (comment-automations D5, Q16): who wrote it, its
 * words, and the thread to open, the DM's when one was queued. `dmState` is the DM's own state, never a copy.
 */
export interface CommentAnswerDTO {
  commentId: string;
  personName: string | null;
  personHandle: string | null;
  text: string | null;
  conversationId: string | null;
  dmState: MessageState | null;
}
