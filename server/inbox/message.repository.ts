import { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { INBOX_MESSAGE_KIND, MESSAGE_AUTHOR, MESSAGE_DIRECTION, MESSAGE_STATE, statesBelow, type InboxMessageKind, type MessageAuthor, type MessageDirection, type MessageState } from "./inbox.types";

/** The one writer of `Message` (Invariant 5): stored once by its dedupe key (R12), its state only ever raised (D2). */

type Tx = Prisma.TransactionClient;

export interface NewMessage {
  /** Made by the caller, because the body is sealed to the row before it is written. */
  id: string;
  conversationId: string;
  orgId: string;
  direction: MessageDirection;
  author: MessageAuthor;
  kind: InboxMessageKind;
  label: string | null;
  bodySealed: string | null;
  attachmentRef: string | null;
  refersTo: string | null;
  platformMessageId: string | null;
  dedupeKey: string;
  state: MessageState | null;
  sentAt: Date;
  memberId?: string | null;
  sendAfter?: Date | null;
  /** Reply buttons an automatic message offers (enquiry-autoreplies D7). */
  buttons?: Prisma.InputJsonValue;
  /** A template sent from the thread: campaigns' send id, which its statuses carry (inbox-whatsapp D3). */
  templateSendId?: string | null;
  /** Why a send was refused before it left (a template's campaigns reason). */
  errorCode?: string | null;
}

export interface StatusChange {
  orgId: string;
  platformMessageId: string;
  /** Our row id, as WhatsApp echoes it back (ADR-0090): settles a send whose answer we never read. */
  callbackRef: string | null;
  state: MessageState;
  errorCode: string | null;
}

const ROW = {
  id: true,
  direction: true,
  author: true,
  memberId: true,
  kind: true,
  label: true,
  bodySealed: true,
  attachmentRef: true,
  refersTo: true,
  state: true,
  errorCode: true,
  sendAfter: true,
  sentAt: true,
  createdAt: true,
  changeSeq: true,
  hidden: true,
} as const satisfies Prisma.MessageSelect;
export type MessageRow = Prisma.MessageGetPayload<{ select: typeof ROW }>;

const UNSENT_SLICE = 10_000;

export const messageRepository = {
  /** A thread newest first, from before `before` when paging up; on `(conversationId, sentAt, id)`. */
  async thread(orgId: string, conversationId: string, before: { at: Date; id: string } | null, take: number): Promise<MessageRow[]> {
    return prisma.message.findMany({
      where: {
        orgId,
        conversationId,
        ...(before ? { OR: [{ sentAt: { lt: before.at } }, { sentAt: before.at, id: { lt: before.id } }] } : {}),
      },
      orderBy: [{ sentAt: "desc" }, { id: "desc" }],
      take,
      select: ROW,
    });
  },

  async latestSeq(orgId: string, conversationId: string): Promise<bigint> {
    const { _max } = await prisma.message.aggregate({ where: { orgId, conversationId }, _max: { changeSeq: true } });
    return _max.changeSeq ?? BigInt(0);
  },

  /** An open thread's new or changed messages, in commit order per shop (Q17). */
  async changedSince(orgId: string, conversationId: string, after: bigint, take: number): Promise<MessageRow[]> {
    return prisma.message.findMany({ where: { orgId, conversationId, changeSeq: { gt: after } }, orderBy: { changeSeq: "asc" }, take, select: ROW });
  },

  /** Answers the ids actually written: a row whose dedupe key is already stored is skipped, not repeated. */
  async insert(tx: Tx, rows: readonly NewMessage[]): Promise<Set<string>> {
    if (rows.length === 0) return new Set();
    const written = await tx.message.createManyAndReturn({ data: [...rows], skipDuplicates: true, select: { id: true } });
    return new Set(written.map((row) => row.id));
  },

  /**
   * Raises our sent message to the status Meta reports, never lowers it (READ never returns to
   * DELIVERED), in one conditional statement. Answers the conversations whose rows moved.
   */
  async applyStatus(tx: Tx, change: StatusChange): Promise<string[]> {
    const below = statesBelow(change.state);
    if (below.length === 0) return [];
    // Our row id on a reply; campaigns' send id on a template sent from the thread (inbox-whatsapp D3).
    const byCallback = change.callbackRef ? Prisma.sql`OR "id" = ${change.callbackRef} OR "templateSendId" = ${change.callbackRef}` : Prisma.empty;
    const rows = await tx.$queryRaw<Array<{ conversationId: string }>>`
      UPDATE "Message"
      SET "state" = ${change.state},
          "errorCode" = COALESCE(${change.errorCode}, "errorCode"),
          "platformMessageId" = COALESCE("platformMessageId", ${change.platformMessageId}),
          "changeSeq" = nextval('"Message_changeSeq_seq"'),
          "updatedAt" = timezone('UTC', now())
      WHERE "orgId" = ${change.orgId}
        AND ("platformMessageId" = ${change.platformMessageId} ${byCallback})
        AND "state" IN (${Prisma.join(below)})
      RETURNING "conversationId"`;
    return rows.map((row) => row.conversationId);
  },

  /** A message of the thread that a platform knows by its id: a comment, for hiding or a private reply. */
  async inThread(orgId: string, conversationId: string, where: { id: string } | { platformMessageId: string }) {
    return await prisma.message.findFirst({
      where: { orgId, conversationId, ...where },
      select: { id: true, direction: true, platformMessageId: true, sentAt: true, hidden: true },
    });
  },

  /**
   * What a checkout link sent in this thread was made for (inbox-core Q31): the buyer's carts (an order card's link)
   * and the keys automatic replies went under (a product answer's or a comment DM's link).
   */
  async linkSourcesIn(orgId: string, conversationId: string, automaticPrefix: string): Promise<{ cartIds: string[]; automaticKeys: string[] }> {
    const [carts, automatic] = await Promise.all([
      prisma.message.findMany({ where: { orgId, conversationId, kind: INBOX_MESSAGE_KIND.CART }, select: { id: true } }),
      prisma.message.findMany({
        where: { orgId, conversationId, author: MESSAGE_AUTHOR.AUTOMATIC, dedupeKey: { startsWith: automaticPrefix } },
        select: { dedupeKey: true },
      }),
    ]);
    return { cartIds: carts.map((m) => m.id), automaticKeys: automatic.map((m) => m.dedupeKey.slice(automaticPrefix.length)) };
  },

  /** The platform hid or showed the comment (inbox-instagram D4): stored as it now is. Answers its conversation. */
  async setHidden(tx: Tx, orgId: string, id: string, hidden: boolean): Promise<string | null> {
    const rows = await tx.$queryRaw<Array<{ conversationId: string }>>`
      UPDATE "Message" SET "hidden" = ${hidden}, "changeSeq" = nextval('"Message_changeSeq_seq"'), "updatedAt" = timezone('UTC', now())
      WHERE "id" = ${id} AND "orgId" = ${orgId}
      RETURNING "conversationId"`;
    return rows[0]?.conversationId ?? null;
  },

  /** The shop's rows the platform knows by these ids: comments, for an automation's activity (comment-automations D5). */
  async byPlatformIds(orgId: string, platformMessageIds: readonly string[]) {
    if (platformMessageIds.length === 0) return [];
    return await prisma.message.findMany({
      where: { orgId, platformMessageId: { in: [...platformMessageIds] } },
      select: { id: true, conversationId: true, platformMessageId: true, bodySealed: true },
    });
  },

  /** Where each of the shop's sends stands, and its thread. */
  async statesOf(orgId: string, ids: readonly string[]) {
    if (ids.length === 0) return [];
    return await prisma.message.findMany({ where: { orgId, id: { in: [...ids] } }, select: { id: true, conversationId: true, state: true } });
  },

  /** How many of these sends the platform has not taken yet. */
  async unsentCount(orgId: string, ids: readonly string[], unsent: readonly MessageState[]): Promise<number> {
    let total = 0;
    // In slices: a viral post's week of DMs passes Postgres's 65,535 bind parameters.
    for (let at = 0; at < ids.length; at += UNSENT_SLICE) {
      total += await prisma.message.count({ where: { orgId, id: { in: ids.slice(at, at + UNSENT_SLICE) }, state: { in: [...unsent] } } });
    }
    return total;
  },

  /**
   * Our sends in a thread that may have left and have no echo yet, oldest first (inbox-instagram Q15): sent within
   * `around`, or still in flight (claimed, uncertain) and touched since its start.
   */
  async awaitingEcho(orgId: string, platform: string, threadKey: string, kind: string, around: { from: Date; to: Date }, page: { skip: number; take: number }) {
    return await prisma.message.findMany({
      where: {
        orgId,
        direction: MESSAGE_DIRECTION.OUT,
        author: { in: [MESSAGE_AUTHOR.MEMBER, MESSAGE_AUTHOR.AUTOMATIC] },
        echoedAt: null,
        kind,
        conversation: { orgId, platform, threadKey },
        OR: [
          { state: { in: [MESSAGE_STATE.SENT, MESSAGE_STATE.DELIVERED, MESSAGE_STATE.READ] }, sentAt: { gte: around.from, lte: around.to } },
          { state: { in: [MESSAGE_STATE.CLAIMED, MESSAGE_STATE.UNCERTAIN] }, updatedAt: { gte: around.from } },
        ],
      },
      orderBy: [{ sentAt: "asc" }, { id: "asc" }],
      skip: page.skip,
      take: page.take,
      select: { id: true, kind: true, bodySealed: true },
    });
  },

  /**
   * The platform's echo attached to our row, once: its id becomes the row's, so receipts and reactions naming it
   * land here. A row still claimed or uncertain is sent, since the echo proves it left. Answers its conversation.
   */
  async attachEcho(tx: Tx, orgId: string, id: string, platformMessageId: string, at: Date): Promise<string | null> {
    const inFlight = Prisma.join([MESSAGE_STATE.CLAIMED, MESSAGE_STATE.UNCERTAIN]);
    const rows = await tx.$queryRaw<Array<{ conversationId: string }>>`
      UPDATE "Message"
      SET "platformMessageId" = ${platformMessageId},
          "echoedAt" = timezone('UTC', now()),
          "sentAt" = CASE WHEN "state" IN (${inFlight}) THEN ${at} ELSE "sentAt" END,
          "state" = CASE WHEN "state" IN (${inFlight}) THEN ${MESSAGE_STATE.SENT} ELSE "state" END,
          "changeSeq" = nextval('"Message_changeSeq_seq"'),
          "updatedAt" = timezone('UTC', now())
      WHERE "id" = ${id} AND "orgId" = ${orgId} AND "direction" = ${MESSAGE_DIRECTION.OUT} AND "echoedAt" IS NULL
      RETURNING "conversationId"`;
    return rows[0]?.conversationId ?? null;
  },

  /** Whether a row in this shop already carries this platform id: our own send, echoed back. */
  async hasPlatformId(orgId: string, platformMessageId: string): Promise<boolean> {
    return (await prisma.message.count({ where: { orgId, platformMessageId } })) > 0;
  },
};

/** What automatic replies ask of a person's message and its chat (enquiry-autoreplies D2). Never a body. */
export interface AutomaticContextRow {
  conversationId: string;
  kind: string;
  botPausedUntil: Date | null;
  needsYou: boolean;
  personName: string | null;
  firstFromPerson: boolean;
  automaticSince: number;
  productContext: Prisma.JsonValue;
}

/** Automatic replies sent since a time, by the last part of their caller's key (enquiry-autoreplies ux: Success). */
export const automaticCounts = {
  async bySuffix(orgId: string, keyPrefix: string, suffixes: readonly string[], since: Date): Promise<Record<string, number>> {
    const counts = await Promise.all(
      suffixes.map((suffix) =>
        prisma.message.count({
          where: {
            orgId,
            author: MESSAGE_AUTHOR.AUTOMATIC,
            // Only what the platform took: a greeting a member's reply cancelled answered nobody.
            state: { in: [MESSAGE_STATE.SENT, MESSAGE_STATE.DELIVERED, MESSAGE_STATE.READ] },
            sentAt: { gte: since },
            dedupeKey: { startsWith: keyPrefix, endsWith: `:${suffix}` },
          },
        }),
      ),
    );
    return Object.fromEntries(suffixes.map((suffix, i) => [suffix, counts[i]]));
  },
};

export const automaticContext = {
  async of(orgId: string, dedupeKey: string, since: Date): Promise<AutomaticContextRow | null> {
    const row = await prisma.message.findFirst({
      where: { orgId, dedupeKey },
      select: { id: true, sentAt: true, platformMessageId: true, conversation: { select: { id: true, kind: true, botPausedUntil: true, needsYou: true, personName: true, productContext: true } } },
    });
    if (!row?.sentAt) return null;
    const { conversation } = row;
    const [earlier, automatic] = await Promise.all([
      // Another message from the person before this one; a tie in time goes to the lower id, so exactly one is first.
      prisma.message.count({
        where: {
          conversationId: conversation.id,
          direction: MESSAGE_DIRECTION.IN,
          author: MESSAGE_AUTHOR.PERSON,
          NOT: { platformMessageId: row.platformMessageId },
          OR: [{ sentAt: { lt: row.sentAt } }, { sentAt: row.sentAt, id: { lt: row.id } }],
        },
      }),
      prisma.message.count({ where: { conversationId: conversation.id, author: MESSAGE_AUTHOR.AUTOMATIC, createdAt: { gte: since } } }),
    ]);
    return {
      conversationId: conversation.id,
      kind: conversation.kind,
      botPausedUntil: conversation.botPausedUntil,
      needsYou: conversation.needsYou,
      personName: conversation.personName,
      productContext: conversation.productContext,
      firstFromPerson: earlier === 0,
      automaticSince: automatic,
    };
  },
};

/** A shared thread's newest messages, sealed, for support's one open under a live grant (D9). */
export const sharedThread = {
  async newest(conversationId: string, take: number) {
    const rows = await prisma.message.findMany({
      where: { conversationId },
      orderBy: [{ sentAt: "desc" }, { id: "desc" }],
      select: { id: true, direction: true, author: true, kind: true, label: true, bodySealed: true, sentAt: true },
      take,
    });
    return rows.reverse();
  },
};

/** The thread a send goes to, read with the message (inbox-core D6). */
export interface SendRow {
  id: string;
  orgId: string;
  direction: string;
  conversationId: string;
  author: string;
  kind: string;
  bodySealed: string | null;
  attachmentRef: string | null;
  /** On a member's DM, the comment a private reply answers (inbox-instagram D3). */
  refersTo: string | null;
  state: string | null;
  sendAfter: Date | null;
  errorCode: string | null;
  sendAttempts: number;
  buttons: Prisma.JsonValue | null;
  conversation: {
    connectionId: string;
    platform: string;
    kind: string;
    personKey: string;
    threadKey: string;
    postRef: string | null;
    lastInboundAt: Date | null;
  };
}

const SEND_SELECT = {
  id: true,
  orgId: true,
  direction: true,
  conversationId: true,
  author: true,
  kind: true,
  bodySealed: true,
  attachmentRef: true,
  refersTo: true,
  state: true,
  sendAfter: true,
  errorCode: true,
  sendAttempts: true,
  buttons: true,
  conversation: {
    select: { connectionId: true, platform: true, kind: true, personKey: true, threadKey: true, postRef: true, lastInboundAt: true },
  },
} as const;

type Db = Tx | typeof prisma;

/**
 * One conditional step of an outbound row's life (A-D8): only from the states named, in this shop,
 * with a fresh `changeSeq`. Answers the row's conversation when it moved, so the caller bumps it.
 */
async function move(db: Db, orgId: string, id: string, from: readonly MessageState[], set: Prisma.Sql, extra: Prisma.Sql = Prisma.empty) {
  const rows = await db.$queryRaw<Array<{ conversationId: string; sendAttempts: number }>>`
    UPDATE "Message"
    SET ${set},
        "changeSeq" = nextval('"Message_changeSeq_seq"'),
        "updatedAt" = timezone('UTC', now())
    WHERE "id" = ${id} AND "orgId" = ${orgId} AND "state" IN (${Prisma.join([...from])}) ${extra}
    RETURNING "conversationId", "sendAttempts"`;
  return rows[0] ?? null;
}

export const outboxRepository = {
  async find(orgId: string, id: string): Promise<SendRow | null> {
    return await prisma.message.findFirst({ where: { id, orgId }, select: SEND_SELECT });
  },

  /** A member's double tap names the same client id, so finds the row the first tap made. */
  async findByDedupe(orgId: string, dedupeKey: string): Promise<SendRow | null> {
    return await prisma.message.findFirst({ where: { dedupeKey, orgId }, select: SEND_SELECT });
  },

  /** Undo (Q16): only a held row, so exactly one of Undo and the send wins the race. */
  cancelHeld: (tx: Tx, orgId: string, id: string) =>
    move(tx, orgId, id, [MESSAGE_STATE.HELD], Prisma.sql`"state" = ${MESSAGE_STATE.CANCELLED}`),

  /** The hold is over: the row joins the queue, on the database's clock. */
  releaseHeld: (tx: Tx, orgId: string, id: string) =>
    move(tx, orgId, id, [MESSAGE_STATE.HELD], Prisma.sql`"state" = ${MESSAGE_STATE.QUEUED}`, Prisma.sql`AND "sendAfter" <= timezone('UTC', now())`),

  /** Only a count of one calls the platform (ADR-0090); each claim is one try. */
  claim: (tx: Tx, orgId: string, id: string) =>
    move(tx, orgId, id, [MESSAGE_STATE.QUEUED], Prisma.sql`"state" = ${MESSAGE_STATE.CLAIMED}, "sendAttempts" = "sendAttempts" + 1`),

  /** Back in the queue without a call made (the lane was busy): the try is not counted. */
  unclaimUntried: (tx: Tx, orgId: string, id: string, notBefore: Date) =>
    move(tx, orgId, id, [MESSAGE_STATE.CLAIMED], Prisma.sql`"state" = ${MESSAGE_STATE.QUEUED}, "sendAttempts" = "sendAttempts" - 1, "sendAfter" = ${notBefore}`),

  /** The platform said it did not send: queued again for the one automatic retry (Q9). */
  requeueNotSent: (tx: Tx, orgId: string, id: string, errorCode: string, notBefore: Date) =>
    move(tx, orgId, id, [MESSAGE_STATE.CLAIMED], Prisma.sql`"state" = ${MESSAGE_STATE.QUEUED}, "errorCode" = ${errorCode}, "sendAfter" = ${notBefore}`),

  /**
   * Sent at the platform's answer, also over an UNCERTAIN a second run of the job wrote meanwhile. A
   * status may have raised the row already (WhatsApp echoes our id): it still takes the platform's id.
   */
  async markSent(tx: Tx, orgId: string, id: string, platformMessageId: string, at: Date): Promise<string | null> {
    const moved = await move(
      tx,
      orgId,
      id,
      [MESSAGE_STATE.CLAIMED, MESSAGE_STATE.UNCERTAIN],
      Prisma.sql`"state" = ${MESSAGE_STATE.SENT}, "platformMessageId" = ${platformMessageId}, "errorCode" = NULL, "sentAt" = ${at}`,
    );
    if (moved) return moved.conversationId;
    await tx.$executeRaw`
      UPDATE "Message" SET "platformMessageId" = ${platformMessageId}, "changeSeq" = nextval('"Message_changeSeq_seq"'), "updatedAt" = timezone('UTC', now())
      WHERE "id" = ${id} AND "orgId" = ${orgId} AND "platformMessageId" IS NULL`;
    return null;
  },

  markFailed: (tx: Tx, orgId: string, id: string, from: readonly MessageState[], errorCode: string) =>
    move(tx, orgId, id, from, Prisma.sql`"state" = ${MESSAGE_STATE.FAILED}, "errorCode" = ${errorCode}`),

  markUncertain: (tx: Tx, orgId: string, id: string) =>
    move(tx, orgId, id, [MESSAGE_STATE.CLAIMED], Prisma.sql`"state" = ${MESSAGE_STATE.UNCERTAIN}`),

  /** Try again (R9): the same row, queued afresh with its automatic retry restored. */
  requeueFailed: (tx: Tx, orgId: string, id: string) =>
    move(tx, orgId, id, [MESSAGE_STATE.FAILED], Prisma.sql`"state" = ${MESSAGE_STATE.QUEUED}, "sendAttempts" = 0, "errorCode" = NULL, "sendAfter" = NULL`),
};
