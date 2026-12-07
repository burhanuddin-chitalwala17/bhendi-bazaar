import { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import type { ConversationKind, InboxMessageKind } from "./inbox.types";
import { CONVERSATION_KIND, SORT_RANK } from "./inbox.types";
import { INBOX_FILTER, type InboxFilter } from "./inbox-view.types";

/**
 * The one writer of `Conversation` (Invariant 5). Every write takes a fresh `changeSeq`, the change
 * feed's cursor (A-D14); a thread's order and preview follow platform time, never arrival (D2).
 */

type Tx = Prisma.TransactionClient;

export interface ConversationKey {
  orgId: string;
  connectionId: string;
  platform: string;
  kind: ConversationKind;
  threadKey: string;
  personKey: string;
  personName: string | null;
  personHandle: string | null;
  personPhone: string | null;
  postRef: string | null;
  at: Date;
  /** The platform account the thread is with, for retention (decisions Q20). */
  accountRef?: string | null;
  /** A comment thread's top comment: its author is the thread's person, whatever reply arrived first. */
  startsThread?: boolean;
}

export interface Arrival {
  at: Date;
  inbound: boolean;
  kind: InboxMessageKind;
  /** Sealed for this conversation's row, or null when the list names the row by its kind. */
  previewSealed: string | null;
}

/** What every read of a conversation selects: the list row, a thread's header and the feed share it. */
const ROW = {
  id: true,
  connectionId: true,
  platform: true,
  kind: true,
  personName: true,
  personHandle: true,
  personPhone: true,
  postRef: true,
  lastMessageAt: true,
  lastInboundAt: true,
  lastMessageKind: true,
  lastPreviewSealed: true,
  unread: true,
  needsYou: true,
  needsYouReason: true,
  autoAnswered: true,
  sortRank: true,
  window: true,
  privateReplySentAt: true,
  privateReplyConversationId: true,
  threadKey: true,
  changeSeq: true,
} as const satisfies Prisma.ConversationSelect;
export type ConversationRow = Prisma.ConversationGetPayload<{ select: typeof ROW }>;

const FILTER_WHERE: Record<InboxFilter, Prisma.ConversationWhereInput> = {
  [INBOX_FILTER.NEEDS_YOU]: { needsYou: true },
  [INBOX_FILTER.UNREAD]: { unread: true },
  [INBOX_FILTER.AUTO]: { autoAnswered: true },
};

/** Where a list page resumes: the last row's rank, time and id. */
export interface ListCursor {
  rank: number;
  at: Date;
  id: string;
}

/** `sortRank` 0 is Needs you, read oldest first; 1 is the rest, newest first (ux). Each matches the one index's scan. */
function segment(where: Prisma.ConversationWhereInput, rank: number, after: ListCursor | null, take: number) {
  const oldestFirst = rank === 0;
  const keyset: Prisma.ConversationWhereInput = !after
    ? {}
    : oldestFirst
      ? { OR: [{ lastMessageAt: { gt: after.at } }, { lastMessageAt: after.at, id: { lt: after.id } }] }
      : { OR: [{ lastMessageAt: { lt: after.at } }, { lastMessageAt: after.at, id: { gt: after.id } }] };
  return prisma.conversation.findMany({
    where: { AND: [where, { sortRank: rank }, keyset] },
    orderBy: oldestFirst ? [{ lastMessageAt: "asc" }, { id: "desc" }] : [{ lastMessageAt: "desc" }, { id: "asc" }],
    take,
    select: ROW,
  });
}

/** A typed prefix, its LIKE wildcards made literal. */
const prefixOf = (q: string) => `${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

const bump = (tx: Tx, id: string) =>
  tx.$executeRaw`UPDATE "Conversation" SET "changeSeq" = nextval('"Conversation_changeSeq_seq"'), "updatedAt" = timezone('UTC', now()) WHERE "id" = ${id}`;

export const conversationRepository = {
  /**
   * The thread a fact belongs to, made on first sight (Q2). A DM takes the person's newest name, handle
   * and number; a comment thread keeps the person who started it, whoever replies.
   */
  async ensure(tx: Tx, key: ConversationKey): Promise<string> {
    const named = key.kind === CONVERSATION_KIND.DM;
    const starter = key.kind === CONVERSATION_KIND.COMMENT && key.startsThread === true;
    const { id } = await tx.conversation.upsert({
      where: { orgId_platform_threadKey: { orgId: key.orgId, platform: key.platform, threadKey: key.threadKey } },
      create: {
        orgId: key.orgId,
        connectionId: key.connectionId,
        platform: key.platform,
        kind: key.kind,
        threadKey: key.threadKey,
        personKey: key.personKey,
        personName: key.personName,
        personHandle: key.personHandle,
        personPhone: key.personPhone,
        postRef: key.postRef,
        lastMessageAt: key.at,
        accountRef: key.accountRef ?? null,
      },
      update: {
        connectionId: key.connectionId,
        // A WhatsApp number is the person's on every account: the thread follows them to the shop's present one.
        ...(key.accountRef ? { accountRef: key.accountRef } : {}),
        ...(named && key.personName ? { personName: key.personName } : {}),
        ...(named && key.personHandle ? { personHandle: key.personHandle } : {}),
        ...(named && key.personPhone ? { personPhone: key.personPhone } : {}),
        ...(starter ? { personKey: key.personKey, personName: key.personName, personHandle: key.personHandle } : {}),
      },
      select: { id: true },
    });
    return id;
  },

  /**
   * A new message in the thread. Only one at least as new as the newest moves the preview and the
   * unread flag (Q3: unread while the newest is the person's), so a late delivery reads in place.
   */
  async arrived(tx: Tx, id: string, arrival: Arrival): Promise<void> {
    if (arrival.inbound) {
      // A thread nothing waited on starts a new waiting spell, told about afresh (D5, decisions Q19).
      await tx.conversation.updateMany({
        where: { id, lastMessageAt: { lte: arrival.at }, unread: false, needsYou: false, waitingEmittedAt: { not: null } },
        data: { waitingEmittedAt: null },
      });
    }
    await tx.conversation.updateMany({
      where: { id, lastMessageAt: { lte: arrival.at } },
      data: { lastMessageAt: arrival.at, lastPreviewSealed: arrival.previewSealed, lastMessageKind: arrival.kind, unread: arrival.inbound },
    });
    if (arrival.inbound) {
      await tx.conversation.updateMany({
        where: { id, OR: [{ lastInboundAt: null }, { lastInboundAt: { lt: arrival.at } }] },
        data: { lastInboundAt: arrival.at },
      });
    }
    await bump(tx, id);
  },

  /**
   * Moves a DM thread to the person's new key, unless one already holds it (inbox-whatsapp D1, Q12): a
   * message under the new id handled before Meta's notice leaves two threads, both readable.
   */
  async rekey(tx: Tx, change: { orgId: string; platform: string; from: string; to: string; personKey: string }): Promise<void> {
    await tx.$executeRaw`
      UPDATE "Conversation"
      SET "threadKey" = ${change.to}, "personKey" = ${change.personKey},
          "changeSeq" = nextval('"Conversation_changeSeq_seq"'), "updatedAt" = timezone('UTC', now())
      WHERE "orgId" = ${change.orgId} AND "platform" = ${change.platform} AND "threadKey" = ${change.from}
        AND NOT EXISTS (
          SELECT 1 FROM "Conversation" c
          WHERE c."orgId" = ${change.orgId} AND c."platform" = ${change.platform} AND c."threadKey" = ${change.to}
        )`;
  },

  /** One page of a tab: Needs you rows first, then the rest, resuming after `after` (D1's one index). */
  async page(orgId: string, platform: string, filter: InboxFilter | null, after: ListCursor | null, take: number): Promise<ConversationRow[]> {
    const where: Prisma.ConversationWhereInput = { orgId, platform, ...(filter ? FILTER_WHERE[filter] : {}) };
    const rows = !after || after.rank === 0 ? await segment(where, 0, after, take) : [];
    if (rows.length < take) rows.push(...(await segment(where, 1, after?.rank === 1 ? after : null, take - rows.length)));
    return rows;
  },

  /** A name or handle by lowered prefix (a typed `@` dropped), or a phone's last four digits, on D8's indexes; the list's order. */
  async search(orgId: string, platform: string, q: string, take: number): Promise<ConversationRow[]> {
    const like = prefixOf(q.replace(/^@/, ""));
    const lastFour = /^\d{4}$/.test(q) ? Prisma.sql`OR right("personPhone", 4) = ${q}` : Prisma.empty;
    const hits = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Conversation"
      WHERE "orgId" = ${orgId} AND "platform" = ${platform}
        AND (lower("personName") LIKE ${like} OR lower("personHandle") LIKE ${like} ${lastFour})
      ORDER BY "sortRank", CASE WHEN "sortRank" = 0 THEN "lastMessageAt" END, "lastMessageAt" DESC, "id"
      LIMIT ${take}`;
    const rows = await prisma.conversation.findMany({ where: { id: { in: hits.map((hit) => hit.id) } }, select: ROW });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return hits.flatMap((hit) => byId.get(hit.id) ?? []);
  },

  /** The shop's threads among `ids`, newest first; another shop's or a deleted one is simply absent. */
  async inShopAmong(orgId: string, ids: readonly string[]): Promise<ConversationRow[]> {
    if (ids.length === 0) return [];
    return prisma.conversation.findMany({ where: { orgId, id: { in: [...ids] } }, orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }], select: ROW });
  },

  async inShop(orgId: string, id: string): Promise<ConversationRow | null> {
    return prisma.conversation.findFirst({ where: { id, orgId }, select: ROW });
  },

  /** What the details panel asks of a chat: who wrote, by number, and what it is about. */
  async detailsOf(orgId: string, id: string) {
    return prisma.conversation.findFirst({ where: { id, orgId }, select: { platform: true, kind: true, personKey: true, personPhone: true, productContext: true } });
  },

  /** Read for the whole shop (Q3), only if nothing newer than what the member saw has arrived. Answers whether it moved. */
  async markRead(tx: Tx, orgId: string, id: string, seenThrough: Date): Promise<boolean> {
    const { count } = await tx.conversation.updateMany({ where: { id, orgId, unread: true, lastMessageAt: { lte: seenThrough } }, data: { unread: false } });
    return count > 0;
  },

  /**
   * The shop's feed lock, the first statement of every inbox write transaction (decisions Q23). The
   * trigger takes it too, but only after the row it fires on is locked; taking it first keeps one
   * lock order, so a write and a status on the same thread queue instead of deadlocking.
   */
  async lockFeed(tx: Tx, orgId: string): Promise<void> {
    await tx.$executeRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`inbox-feed:${orgId}`}, 0))) AS locked`;
  },

  /** Each tab's counts off the partial indexes, and how many need the shop either way (D4, decisions Q24). */
  async counts(orgId: string): Promise<Array<{ platform: string; needsYou: number; unread: number; either: number }>> {
    return prisma.$queryRaw`
      SELECT "platform",
             (count(*) FILTER (WHERE "needsYou"))::int AS "needsYou",
             (count(*) FILTER (WHERE "unread"))::int AS "unread",
             count(*)::int AS "either"
      FROM "Conversation"
      WHERE "orgId" = ${orgId} AND ("needsYou" OR "unread")
      GROUP BY "platform"
      ORDER BY "platform"`;
  },

  /** The platforms a shop holds chats from (R1's tabs). */
  async platforms(orgId: string): Promise<string[]> {
    const rows = await prisma.conversation.findMany({ where: { orgId }, distinct: ["platform"], select: { platform: true } });
    return rows.map((row) => row.platform);
  },

  async latestSeq(orgId: string): Promise<bigint> {
    const { _max } = await prisma.conversation.aggregate({ where: { orgId }, _max: { changeSeq: true } });
    return _max.changeSeq ?? BigInt(0);
  },

  /** The feed (D11): numbers commit in order per shop (Q17, the migration's trigger), so reading past one skips nothing. */
  async changedSince(orgId: string, after: bigint, take: number): Promise<ConversationRow[]> {
    return prisma.conversation.findMany({ where: { orgId, changeSeq: { gt: after } }, orderBy: { changeSeq: "asc" }, take, select: ROW });
  },

  /** Something in the thread changed without a new message (a status, a reaction, an edit). */
  async touched(tx: Tx, ids: readonly string[]): Promise<void> {
    for (const id of new Set(ids)) await bump(tx, id);
  },

  /** Whether a DM thread has neither name nor handle yet (inbox-instagram Q16). */
  async unnamed(tx: Tx, id: string): Promise<boolean> {
    return (await tx.conversation.count({ where: { id, kind: CONVERSATION_KIND.DM, personName: null, personHandle: null } })) === 1;
  },

  /** DM threads still with neither name nor handle, newest first, on platforms that can name people: a backfill's list. */
  async unnamedThreads(platforms: readonly string[], take: number): Promise<Array<{ id: string; orgId: string }>> {
    return await prisma.conversation.findMany({
      where: { platform: { in: [...platforms] }, kind: CONVERSATION_KIND.DM, personName: null, personHandle: null },
      select: { id: true, orgId: true },
      orderBy: { lastMessageAt: "desc" },
      take,
    });
  },

  /** The shop's DM thread still to be named, and whom to ask about; null once it has a name or a handle. */
  async awaitingName(orgId: string, id: string): Promise<{ platform: string; connectionId: string; personKey: string } | null> {
    return await prisma.conversation.findFirst({
      where: { id, orgId, kind: CONVERSATION_KIND.DM, personName: null, personHandle: null },
      select: { platform: true, connectionId: true, personKey: true },
    });
  },

  /** The person's profile on a thread, filling only what is empty. Answers whether it changed. */
  async namedFromProfile(tx: Tx, orgId: string, id: string, profile: { name: string | null; handle: string | null }): Promise<boolean> {
    const changed = await tx.$executeRaw`
      UPDATE "Conversation"
      SET "personName" = COALESCE("personName", ${profile.name}), "personHandle" = COALESCE("personHandle", ${profile.handle}),
          "changeSeq" = nextval('"Conversation_changeSeq_seq"'), "updatedAt" = timezone('UTC', now())
      WHERE "id" = ${id} AND "orgId" = ${orgId} AND "personName" IS NULL AND "personHandle" IS NULL`;
    return changed === 1;
  },
};

/** A thread the waiting sweep claimed: told about once per waiting spell (D5, decisions Q19). */
export interface WaitingClaim {
  id: string;
  orgId: string;
  platform: string;
}

/**
 * Waiting and Needs you (D5) and retention (D10): still the one writer of `Conversation`. Waiting is
 * Needs you or unread, with the newest message from the person at least four hours old.
 */
export const conversationCare = {
  /** Answers the thread's newest inbound time, or undefined when there is no such thread. */
  async markNeedsYou(tx: Tx, id: string, reason: string): Promise<{ lastInboundAt: Date | null } | undefined> {
    const rows = await tx.$queryRaw<Array<{ lastInboundAt: Date | null }>>`
      UPDATE "Conversation"
      SET "needsYou" = true, "needsYouReason" = ${reason}, "sortRank" = ${SORT_RANK.NEEDS_YOU},
          "waitingEmittedAt" = CASE WHEN "needsYou" OR "unread" THEN "waitingEmittedAt" ELSE NULL END,
          "changeSeq" = nextval('"Conversation_changeSeq_seq"'), "updatedAt" = timezone('UTC', now())
      WHERE "id" = ${id}
      RETURNING "lastInboundAt"`;
    return rows[0];
  },

  /** Claims up to `take` threads waiting since `cutoff` and not yet told about, oldest first; a racing sweep skips them. */
  async claimWaiting(tx: Tx, cutoff: Date, now: Date, take: number): Promise<WaitingClaim[]> {
    return await tx.$queryRaw<WaitingClaim[]>`
      UPDATE "Conversation" SET "waitingEmittedAt" = ${now}
      WHERE "id" IN (
        SELECT "id" FROM "Conversation"
        WHERE "waitingEmittedAt" IS NULL AND ("needsYou" OR "unread") AND "lastInboundAt" <= ${cutoff}
        ORDER BY "lastInboundAt"
        LIMIT ${take}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING "id", "orgId", "platform"`;
  },

  /** The newest-inbound time of the thread that will start waiting soonest, or null when none will. */
  async nextWaiting(): Promise<Date | null> {
    const rows = await prisma.$queryRaw<Array<{ at: Date | null }>>`
      SELECT MIN("lastInboundAt") AS "at" FROM "Conversation"
      WHERE "waitingEmittedAt" IS NULL AND ("needsYou" OR "unread") AND "lastInboundAt" IS NOT NULL`;
    return rows[0]?.at ?? null;
  },

  async waitingState(ids: readonly string[]): Promise<Array<{ id: string; needsYou: boolean; unread: boolean }>> {
    if (ids.length === 0) return [];
    return await prisma.conversation.findMany({ where: { id: { in: [...ids] } }, select: { id: true, needsYou: true, unread: true } });
  },

  /** What the chat is about, last reference wins (product-answers D1); a DM of this shop only. */
  async setProductContext(tx: Tx, orgId: string, id: string, context: Prisma.InputJsonObject): Promise<boolean> {
    const { count } = await tx.conversation.updateMany({ where: { id, orgId, kind: CONVERSATION_KIND.DM }, data: { productContext: context } });
    return count === 1;
  },

  /** The shop a thread belongs to, so a writer can take that shop's feed lock first (decisions Q23). */
  async orgOf(id: string): Promise<string | null> {
    return (await prisma.conversation.findUnique({ where: { id }, select: { orgId: true } }))?.orgId ?? null;
  },

  async ofShop(orgId: string, id: string): Promise<{ id: string; orgId: string } | null> {
    return await prisma.conversation.findFirst({ where: { id, orgId }, select: { id: true, orgId: true } });
  },

  /** Names for the privacy sheet; a deleted thread is simply absent. */
  async names(orgId: string, ids: readonly string[]): Promise<Array<{ id: string; personName: string | null; personHandle: string | null; personPhone: string | null }>> {
    if (ids.length === 0) return [];
    return await prisma.conversation.findMany({
      where: { orgId, id: { in: [...ids] } },
      select: { id: true, personName: true, personHandle: true, personPhone: true },
    });
  },

  /**
   * Up to `take` threads retention may delete for a settled connection (D10): every one when it is
   * disconnected, else those with an account it is no longer on. A thread whose account is unknown is kept.
   */
  async retired(connectionId: string, liveAccountId: string | null, disconnected: boolean, take: number): Promise<string[]> {
    const where: Prisma.ConversationWhereInput | null = disconnected
      ? { connectionId }
      : liveAccountId
        ? { connectionId, accountRef: { not: null }, NOT: { accountRef: liveAccountId } }
        : null;
    if (!where) return [];
    const rows = await prisma.conversation.findMany({
      where,
      select: { id: true },
      take,
    });
    return rows.map((row) => row.id);
  },

  /** The ids a person had in every shop, by the username or number they gave us (privacy policy §8). */
  async personKeysByContact(platform: string, contact: { handle?: string; phone?: string }): Promise<string[]> {
    const rows = await prisma.conversation.findMany({
      where: {
        platform,
        ...(contact.handle ? { personHandle: { equals: contact.handle, mode: "insensitive" } } : {}),
        ...(contact.phone ? { personPhone: contact.phone } : {}),
      },
      select: { personKey: true },
      distinct: ["personKey"],
      take: 100,
    });
    return rows.map((row) => row.personKey);
  },

  /** A person's threads in every shop (meta-foundation D7): what they started, by their platform id. */
  async ofPerson(platform: string, personKey: string, take: number): Promise<string[]> {
    const rows = await prisma.conversation.findMany({ where: { platform, personKey }, select: { id: true }, take });
    return rows.map((row) => row.id);
  },

  /** Deletes the threads, their messages and shares with them (cascade); the open log stays (SealAccess). */
  async remove(ids: readonly string[]): Promise<number> {
    if (ids.length === 0) return 0;
    const { count } = await prisma.conversation.deleteMany({ where: { id: { in: [...ids] } } });
    return count;
  },
};

/** What a member's reply needs of its thread (inbox-core D6). */
export interface ReplyTarget {
  id: string;
  connectionId: string;
  platform: string;
  kind: string;
  personKey: string;
  threadKey: string;
  postRef: string | null;
  lastInboundAt: Date | null;
  personName: string | null;
  personHandle: string | null;
  personPhone: string | null;
  accountRef: string | null;
}

export const conversationReplies = {
  /** Whether a member's reply pauses automatic replies now, read under the feed lock a member's send also takes. */
  async botPaused(tx: Prisma.TransactionClient, orgId: string, id: string, now: Date): Promise<boolean> {
    return (await tx.conversation.count({ where: { id, orgId, botPausedUntil: { gt: now } } })) > 0;
  },

  async target(orgId: string, id: string): Promise<ReplyTarget | null> {
    return await prisma.conversation.findFirst({
      where: { id, orgId },
      select: {
        id: true,
        connectionId: true,
        platform: true,
        kind: true,
        personKey: true,
        threadKey: true,
        postRef: true,
        lastInboundAt: true,
        personName: true,
        personHandle: true,
        personPhone: true,
        accountRef: true,
      },
    });
  },

  /** The thread a top-level comment started, found by the platform's comment id (comment-automations D4). */
  async commentThread(orgId: string, platform: string, commentId: string): Promise<{ id: string } | null> {
    return await prisma.conversation.findUnique({
      where: { orgId_platform_threadKey: { orgId, platform, threadKey: `comment:${commentId}` } },
      select: { id: true },
    });
  },

  /**
   * The comment thread's one private reply (inbox-instagram D3, A4): claimed only while none is, with the
   * DM it went into. False when one already was: the second is refused before anything is called.
   */
  async claimPrivateReply(tx: Tx, orgId: string, id: string, dmConversationId: string, at: Date): Promise<boolean> {
    const { count } = await tx.conversation.updateMany({
      where: { id, orgId, kind: CONVERSATION_KIND.COMMENT, privateReplySentAt: null },
      data: { privateReplySentAt: at, privateReplyConversationId: dmConversationId },
    });
    return count === 1;
  },

  /** A person's DM thread with the shop on a platform, by the key their messages carry. */
  async dmOf(orgId: string, platform: string, personKey: string): Promise<string | null> {
    const row = await prisma.conversation.findUnique({
      where: { orgId_platform_threadKey: { orgId, platform, threadKey: `dm:${personKey}` } },
      select: { id: true },
    });
    return row?.id ?? null;
  },

  /** Whether the shop has any thread with this person, by number or by key (consent-core Q1). */
  async anyWith(orgId: string, platform: string, person: { phoneE164: string | null; personKey: string | null }): Promise<boolean> {
    const or: Prisma.ConversationWhereInput[] = [];
    if (person.phoneE164) or.push({ personPhone: person.phoneE164 }, { personKey: person.phoneE164 });
    if (person.personKey) or.push({ personKey: person.personKey });
    if (or.length === 0) return false;
    return (await prisma.conversation.count({ where: { orgId, platform, OR: or }, take: 1 })) > 0;
  },

  /** A member answered (D6): it no longer needs the shop, and automatic replies pause in it (enquiry-autoreplies R7). */
  async memberReplied(tx: Tx, orgId: string, id: string, botPausedUntil: Date): Promise<void> {
    await tx.$executeRaw`
      UPDATE "Conversation"
      SET "needsYou" = false, "needsYouReason" = NULL, "sortRank" = ${SORT_RANK.OTHER},
          "botPausedUntil" = GREATEST(COALESCE("botPausedUntil", ${botPausedUntil}), ${botPausedUntil}),
          "changeSeq" = nextval('"Conversation_changeSeq_seq"'), "updatedAt" = timezone('UTC', now())
      WHERE "id" = ${id} AND "orgId" = ${orgId}`;
  },
};
