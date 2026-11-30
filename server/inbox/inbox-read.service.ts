import { conversationSources } from "@server/channels/conversation-source.service";
import { DomainError, NotFoundError } from "@server/shared/domain-error";
import { prisma } from "@server/shared/prisma";
import { seal } from "@server/shared/seal/seal";
import { conversationReplies, conversationRepository, type ConversationRow } from "./conversation.repository";
import { messageRepository, type MessageRow } from "./message.repository";
import { CONVERSATION_KIND, INBOX_MESSAGE_KIND, type ConversationKind, type InboxMessageKind, type MessageAuthor, type MessageDirection, type MessageState } from "./inbox.types";
import {
  CHANGES_PAGE,
  INBOX_PAGE,
  THREAD_PAGE,
  type ConversationPageDTO,
  type ConversationRowDTO,
  type InboxChangesDTO,
  type InboxCountsDTO,
  type InboxFilter,
  type InboxPlatform,
  type LocationDTO,
  type MessageDTO,
  type PrivateReplyStateDTO,
  type ThreadDTO,
} from "./inbox-view.types";

/**
 * What a shop's members read of its inbox (inbox-core unit 2): the list, a thread, read state,
 * counts, search and the change feed. Called only from the shop's own member routes, which is the
 * privilege `seal.open` asks for (A-D12).
 */

/** A body that will not open (a rotated-away key, a pasted row) reads as none, never as an error page. */
async function opened(orgId: string, table: "Conversation" | "Message", rowId: string, sealed: string | null): Promise<string | null> {
  if (!sealed) return null;
  try {
    return await seal.open({ orgId, table, rowId }, sealed);
  } catch {
    return null;
  }
}

async function rowDTO(orgId: string, row: ConversationRow): Promise<ConversationRowDTO> {
  return {
    id: row.id,
    platform: row.platform as InboxPlatform,
    kind: row.kind as ConversationKind,
    personName: row.personName,
    personHandle: row.personHandle,
    personPhone: row.personPhone,
    postRef: row.postRef,
    lastMessageAt: row.lastMessageAt.toISOString(),
    lastMessageKind: row.lastMessageKind as InboxMessageKind | null,
    preview: await opened(orgId, "Conversation", row.id, row.lastPreviewSealed),
    unread: row.unread,
    needsYou: row.needsYou,
    needsYouReason: row.needsYouReason,
    autoAnswered: row.autoAnswered,
    changeSeq: row.changeSeq.toString(),
  };
}

const coordinate = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** A location's body is sealed JSON (inbox-whatsapp Q12); one that is not reads as no point rather than as text. */
function locationOf(body: string | null): LocationDTO | null {
  if (!body) return null;
  try {
    const parsed: unknown = JSON.parse(body);
    if (!parsed || typeof parsed !== "object") return null;
    const { place, latitude, longitude } = parsed as Record<string, unknown>;
    return { place: typeof place === "string" ? place : null, latitude: coordinate(latitude), longitude: coordinate(longitude) };
  } catch {
    return null;
  }
}

async function messageDTO(orgId: string, row: MessageRow): Promise<MessageDTO> {
  const body = await opened(orgId, "Message", row.id, row.bodySealed);
  const isLocation = row.kind === INBOX_MESSAGE_KIND.LOCATION;
  return {
    id: row.id,
    direction: row.direction as MessageDirection,
    author: row.author as MessageAuthor,
    memberId: row.memberId,
    kind: row.kind as InboxMessageKind,
    label: row.label,
    body: isLocation ? null : body,
    location: isLocation ? locationOf(body) : null,
    hasAttachment: row.attachmentRef !== null,
    refersTo: row.refersTo,
    state: row.state as MessageState | null,
    errorCode: row.errorCode,
    sentAt: (row.sentAt ?? row.createdAt).toISOString(),
    changeSeq: row.changeSeq.toString(),
    hidden: row.hidden,
  };
}

/** A comment thread's private reply: whether it went, and the seven days counted from the top comment (spec R4). */
async function privateReplyOf(orgId: string, row: ConversationRow): Promise<PrivateReplyStateDTO | null> {
  if (row.kind !== CONVERSATION_KIND.COMMENT) return null;
  const top = await messageRepository.inThread(orgId, row.id, { platformMessageId: row.threadKey.replace(/^comment:/, "") });
  const closesAt = top?.sentAt ? conversationSources.privateReplyClosesAt(row.platform, top.sentAt) : null;
  return {
    sentAt: row.privateReplySentAt?.toISOString() ?? null,
    conversationId: row.privateReplyConversationId,
    closesAt: closesAt?.toISOString() ?? null,
  };
}

/** Opaque to the client: `<rank>.<ms>.<id>` for the list, `<ms>.<id>` for a thread. */
const encode = (parts: Array<string | number>) => Buffer.from(parts.join("."), "utf8").toString("base64url");

function decode(cursor: string, parts: number): string[] {
  const split = Buffer.from(cursor, "base64url").toString("utf8").split(".");
  if (split.length !== parts || split.some((part) => part === "") || split.slice(0, -1).some((n) => !/^\d+$/.test(n))) {
    throw new DomainError("That page no longer exists", { status: 400 });
  }
  return split;
}

export function decodeListCursor(cursor: string) {
  const [rank, ms, id] = decode(cursor, 3);
  return { rank: Number(rank), at: new Date(Number(ms)), id };
}

export function decodeThreadCursor(cursor: string) {
  const [ms, id] = decode(cursor, 2);
  return { at: new Date(Number(ms)), id };
}

async function requireConversation(orgId: string, id: string): Promise<ConversationRow> {
  const row = await conversationRepository.inShop(orgId, id);
  if (!row) throw new NotFoundError("This conversation was not found");
  return row;
}

export const inboxRead = {
  /** Whether the shop has a thread with this person on the platform: a phone contact with one is kept (consent-core Q1). */
  async hasConversationWith(orgId: string, platform: InboxPlatform, person: { phoneE164: string | null; personKey: string | null }): Promise<boolean> {
    return conversationReplies.anyWith(orgId, platform, person);
  },

  /** One page of a tab (R1, R4a): Needs you first, oldest waiting first; then the rest, newest first (ux). */
  async list(orgId: string, query: { platform: InboxPlatform; filter?: InboxFilter; cursor?: string }): Promise<ConversationPageDTO> {
    const rows = await conversationRepository.page(
      orgId,
      query.platform,
      query.filter ?? null,
      query.cursor ? decodeListCursor(query.cursor) : null,
      INBOX_PAGE + 1,
    );
    const page = rows.slice(0, INBOX_PAGE);
    const last = page.at(-1);
    return {
      rows: await Promise.all(page.map((row) => rowDTO(orgId, row))),
      next: rows.length > INBOX_PAGE && last ? encode([last.sortRank, last.lastMessageAt.getTime(), last.id]) : null,
    };
  },

  /** A person by name or handle prefix, or a phone's last four digits, in the current tab (R11, D8). No message text. */
  async search(orgId: string, platform: InboxPlatform, q: string): Promise<ConversationPageDTO> {
    const rows = await conversationRepository.search(orgId, platform, q.trim().toLowerCase(), INBOX_PAGE);
    return { rows: await Promise.all(rows.map((row) => rowDTO(orgId, row))), next: null };
  },

  /** A thread's newest messages, or the page before `before`; reading never marks it read (that is `markRead`). */
  async thread(orgId: string, conversationId: string, before?: string): Promise<ThreadDTO> {
    const conversation = await requireConversation(orgId, conversationId);
    const rows = await messageRepository.thread(orgId, conversationId, before ? decodeThreadCursor(before) : null, THREAD_PAGE + 1);
    const page = rows.slice(0, THREAD_PAGE);
    const oldest = page.at(-1);
    return {
      conversation: {
        ...(await rowDTO(orgId, conversation)),
        window: conversation.window,
        lastInboundAt: conversation.lastInboundAt?.toISOString() ?? null,
        actions: [...conversationSources.actions(conversation.platform, conversation.kind === CONVERSATION_KIND.COMMENT ? CONVERSATION_KIND.COMMENT : CONVERSATION_KIND.DM)],
        privateReply: await privateReplyOf(orgId, conversation),
      },
      messages: await Promise.all(page.reverse().map((row) => messageDTO(orgId, row))),
      older: rows.length > THREAD_PAGE && oldest ? encode([(oldest.sentAt ?? oldest.createdAt).getTime(), oldest.id]) : null,
    };
  },

  /**
   * Opening a thread marks it read for every member (Q3, D4). Only up to what the member saw: a
   * message newer than `seenThrough` keeps it unread. Idempotent, so two members opening it at once agree (D12).
   */
  async markRead(orgId: string, conversationId: string, seenThrough: Date): Promise<{ unread: boolean }> {
    return prisma.$transaction(async (tx) => {
      await conversationRepository.lockFeed(tx, orgId);
      const row = await requireConversation(orgId, conversationId);
      return { unread: (await conversationRepository.markRead(tx, orgId, conversationId, seenThrough)) ? false : row.unread };
    });
  },

  /** The menu's count and each tab's, read off the partial indexes every time; stored nowhere (D4). */
  async counts(orgId: string): Promise<InboxCountsDTO> {
    const platforms = await conversationRepository.counts(orgId);
    return {
      menu: platforms.reduce((sum, p) => sum + p.either, 0),
      platforms: platforms.map(({ platform, needsYou, unread }) => ({ platform: platform as InboxPlatform, needsYou, unread })),
    };
  },

  /** Where a poll starts: the newest change numbers now, read before the page they go with (D11). */
  async cursors(orgId: string, conversationId?: string): Promise<{ after: string; messagesAfter: string | null }> {
    const [after, messagesAfter] = await Promise.all([
      conversationRepository.latestSeq(orgId),
      conversationId ? messageRepository.latestSeq(orgId, conversationId) : Promise.resolve(null),
    ]);
    return { after: after.toString(), messagesAfter: messagesAfter?.toString() ?? null };
  },

  /**
   * Conversations changed after `after`, and the open thread's messages changed after
   * `messagesAfter` (D11). Change numbers commit in order per shop (Q17), so a cursor never passes
   * a change still in flight. Null when nothing changed, which the route answers as 304.
   */
  async changes(orgId: string, query: { after: bigint; conversationId?: string; messagesAfter?: bigint }): Promise<InboxChangesDTO | null> {
    const thread = query.conversationId ? await requireConversation(orgId, query.conversationId) : null;
    const [conversations, messages] = await Promise.all([
      conversationRepository.changedSince(orgId, query.after, CHANGES_PAGE),
      thread ? messageRepository.changedSince(orgId, thread.id, query.messagesAfter ?? BigInt(0), CHANGES_PAGE) : Promise.resolve([]),
    ]);
    if (conversations.length === 0 && messages.length === 0) return null;
    const messagesAfter = messages.at(-1)?.changeSeq ?? query.messagesAfter ?? null;
    return {
      conversations: await Promise.all(conversations.map((row) => rowDTO(orgId, row))),
      messages: await Promise.all(messages.map((row) => messageDTO(orgId, row))),
      after: (conversations.at(-1)?.changeSeq ?? query.after).toString(),
      messagesAfter: thread ? (messagesAfter ?? BigInt(0)).toString() : null,
    };
  },
};
