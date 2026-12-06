import { conversationSources } from "@server/channels/conversation-source.service";
import { DomainError, NotFoundError } from "@server/shared/domain-error";
import { prisma } from "@server/shared/prisma";
import { seal } from "@server/shared/seal/seal";
import { conversationCare, conversationReplies, conversationRepository, type ConversationRow } from "./conversation.repository";
import { automaticContext, automaticCounts, messageRepository, outboxRepository, type MessageRow } from "./message.repository";
import { socialOwners } from "@server/channels/social-owners.service";
import { mediaAssetService } from "@server/catalog/media-asset.service";
import { FACT_PLATFORMS } from "@server/shared/social-events/facts";
import { automaticKey, CONVERSATION_KIND, INBOX_MESSAGE_KIND, MESSAGE_AUTHOR, MESSAGE_DIRECTION, MESSAGE_STATE, messageKey, productContext, type ConversationKind, type InboxMessageKind, type MessageAuthor, type MessageDirection, type MessageState } from "./inbox.types";
import {
  CHANGES_PAGE,
  INBOX_PAGE,
  THREAD_PAGE,
  type AutomaticReplyContext,
  type ConversationPageDTO,
  type CommentAnswerDTO,
  type ConversationRowDTO,
  type InboxChangesDTO,
  type InboxCountsDTO,
  type InboxFilter,
  type InboxPlatform,
  type InboxTabDTO,
  type LocationDTO,
  type ReplyBoxDTO,
  REPLY_BOX,
  type MessageDTO,
  type PrivateReplyStateDTO,
  type ThreadDTO,
} from "./inbox-view.types";

/** A reply's picture shows in a bubble at most a phone wide: the 800 copy (ADR-0075). */
const REPLY_PICTURE_WIDTH = 800;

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
    lastMessageInbound: row.lastInboundAt?.getTime() === row.lastMessageAt.getTime(),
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
    sendAfter: row.state === MESSAGE_STATE.HELD ? (row.sendAfter?.toISOString() ?? null) : null,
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

/** What the reply box says (R6, D3): asked of the platform's source now, never stored. */
async function replyBoxOf(orgId: string, row: ConversationRow, now: Date): Promise<ReplyBoxDTO> {
  const none = { closesAt: null, freeEndedAt: null };
  const owner = (await socialOwners.of([row.connectionId])).get(row.connectionId);
  if (!owner || owner.orgId !== orgId || !owner.connected) return { state: REPLY_BOX.DISCONNECTED, ...none };
  const input = { kind: row.kind as ConversationKind, lastInboundAt: row.lastInboundAt };
  const window = conversationSources.window(row.platform, { ...input, now });
  if (!window) return { state: REPLY_BOX.NOT_READY, ...none };
  // The window as it stood when the person last wrote ends where free replies ended.
  const free = row.lastInboundAt ? conversationSources.window(row.platform, { ...input, now: row.lastInboundAt }) : null;
  const freeEnded = window.state !== REPLY_BOX.OPEN && free?.closesAt && free.closesAt <= now ? free.closesAt : null;
  return { state: window.state, closesAt: window.closesAt?.toISOString() ?? null, freeEndedAt: freeEnded?.toISOString() ?? null };
}

async function requireConversation(orgId: string, id: string): Promise<ConversationRow> {
  const row = await conversationRepository.inShop(orgId, id);
  if (!row) throw new NotFoundError("This conversation was not found");
  return row;
}

export const inboxRead = {
  /** A person's message as automatic replies see it, once the inbox stored it (A-D7); null when it has not. */
  /** Whether an automatic reply under the caller's key is already in the thread (enquiry-autoreplies D3). */
  async hasAutomaticReply(orgId: string, key: string): Promise<boolean> {
    return (await outboxRepository.findByDedupe(orgId, automaticKey(orgId, key))) !== null;
  },

  /** How many automatic replies whose key ends in each word went since `since` (enquiry-autoreplies ux: Success). */
  async automaticReplyCounts(orgId: string, suffixes: readonly string[], since: Date): Promise<Record<string, number>> {
    return await automaticCounts.bySuffix(orgId, automaticKey(orgId, ""), suffixes, since);
  },

  async forAutomaticReply(orgId: string, platform: InboxPlatform, messageId: string, since: Date): Promise<AutomaticReplyContext | null> {
    const row = await automaticContext.of(orgId, messageKey(orgId, platform, messageId), since);
    if (!row) return null;
    const { kind, productContext: stored, ...rest } = row;
    // A stored shape that no longer reads is no context: a product is never assumed (product-answers Q1).
    const parsed = productContext.safeParse(stored);
    return { ...rest, isDm: kind === CONVERSATION_KIND.DM, productContext: parsed.success ? parsed.data : null };
  },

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
      notes: await conversationSources.tabNotes(orgId, query.platform),
      next: rows.length > INBOX_PAGE && last ? encode([last.sortRank, last.lastMessageAt.getTime(), last.id]) : null,
    };
  },

  /** The rows of chats another domain named (product-answers' "need you"), newest first; none outside this shop. */
  async rows(orgId: string, ids: readonly string[]): Promise<ConversationRowDTO[]> {
    const rows = await conversationRepository.inShopAmong(orgId, ids);
    return Promise.all(rows.map((row) => rowDTO(orgId, row)));
  },

  /** A person by name or handle prefix, or a phone's last four digits, in the current tab (R11, D8). No message text. */
  async search(orgId: string, platform: InboxPlatform, q: string): Promise<ConversationPageDTO> {
    const rows = await conversationRepository.search(orgId, platform, q.trim().toLowerCase(), INBOX_PAGE);
    return { rows: await Promise.all(rows.map((row) => rowDTO(orgId, row))), next: null, notes: await conversationSources.tabNotes(orgId, platform) };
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
        reply: await replyBoxOf(orgId, conversation, new Date()),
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

  /**
   * The tabs (R1): each platform the shop has connected at some time, or holds chats from, in a fixed
   * order. Empty is "nothing connected yet".
   */
  async tabs(orgId: string): Promise<InboxTabDTO[]> {
    const [connections, platforms] = await Promise.all([socialOwners.platformsOf(orgId), conversationRepository.platforms(orgId)]);
    const byPlatform = new Map(connections.map((c) => [c.platform as string, c]));
    const held = new Set(platforms);
    return FACT_PLATFORMS.filter((p) => byPlatform.has(p) || held.has(p)).map((platform) => ({
      platform,
      connected: byPlatform.get(platform)?.connected ?? false,
      handle: byPlatform.get(platform)?.handle ?? null,
    }));
  },

  /**
   * Comments an automation answered, for its activity (comment-automations D5, Q16): the person, the words and
   * the thread to open, the DM's when one was queued, with the DM's own state. Missing ones are left out.
   */
  async commentAnswers(orgId: string, entries: ReadonlyArray<{ commentId: string; messageId: string | null }>): Promise<Map<string, CommentAnswerDTO>> {
    const dmIds = entries.flatMap((e) => (e.messageId ? [e.messageId] : []));
    const [comments, dms] = await Promise.all([
      messageRepository.byPlatformIds(orgId, entries.map((e) => e.commentId)),
      messageRepository.statesOf(orgId, dmIds),
    ]);
    const commentOf = new Map(comments.map((c) => [c.platformMessageId, c]));
    const dmOf = new Map(dms.map((d) => [d.id, d]));
    const people = new Map((await conversationCare.names(orgId, [...new Set(comments.map((c) => c.conversationId))])).map((p) => [p.id, p]));
    const answers = new Map<string, CommentAnswerDTO>();
    for (const entry of entries) {
      const comment = commentOf.get(entry.commentId);
      if (!comment) continue;
      const dm = entry.messageId ? dmOf.get(entry.messageId) : undefined;
      const person = people.get(comment.conversationId);
      answers.set(entry.commentId, {
        commentId: entry.commentId,
        personName: person?.personName ?? null,
        personHandle: person?.personHandle ?? null,
        text: await opened(orgId, "Message", comment.id, comment.bodySealed),
        conversationId: dm?.conversationId ?? comment.conversationId,
        dmState: (dm?.state as MessageState | undefined) ?? null,
      });
    }
    return answers;
  },

  /** How many of these automatic sends the platform has not taken yet: a burst still being answered (comment-automations ux). */
  async stillSending(orgId: string, messageIds: readonly string[]): Promise<number> {
    return await messageRepository.unsentCount(orgId, messageIds, [MESSAGE_STATE.HELD, MESSAGE_STATE.QUEUED, MESSAGE_STATE.CLAIMED]);
  },

  /** A message's file, fetched through its platform on open (D2, R8); null when it cannot be had. */
  async media(orgId: string, messageId: string): Promise<{ bytes: Buffer; mimeType: string | null } | { location: string } | null> {
    const row = await outboxRepository.find(orgId, messageId);
    if (!row?.attachmentRef) return null;
    // A member's picture is a library asset id (Q5), not the platform's media id: it opens from our store.
    if (row.direction === MESSAGE_DIRECTION.OUT && row.author === MESSAGE_AUTHOR.MEMBER) {
      const location = await mediaAssetService.readyImageUrl(orgId, row.attachmentRef, REPLY_PICTURE_WIDTH);
      return location ? { location } : null;
    }
    return await conversationSources.fetchMedia(orgId, row.conversation.platform, row.conversation.connectionId, row.attachmentRef);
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
