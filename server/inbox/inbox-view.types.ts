import type { FactPlatform } from "@server/shared/social-events/facts";
import type { ConversationKind, InboxMessageKind, MessageAuthor, MessageDirection, MessageState } from "./inbox.types";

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
  sentAt: string;
  changeSeq: string;
}

export interface ThreadDTO {
  conversation: ConversationRowDTO & { window: unknown; lastInboundAt: string | null };
  /** Oldest first, the newest page. */
  messages: MessageDTO[];
  /** Pass back as `before` for older messages; null when the thread starts here. */
  older: string | null;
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
