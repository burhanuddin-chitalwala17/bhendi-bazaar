import { Prisma, WritingState } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { WRITING_PURPOSE, suggestionOf, type ListingSuggestField, type ListingSuggestion, type WritingReply, type WritingUsage } from "@server/content/writing/writing.types";

/**
 * The one reader and writer of `Writing` (ADR-0003; ai-listing-assist trd D2). A row is reserved at
 * the call's worst case before the call and moved once, from RESERVED, to the state it ends in; a
 * second move changes nothing.
 */
export interface WritingRow {
  id: string;
  idempotencyKey: string;
  orgId: string;
  subjectKey: string;
  modelId: string | null;
  state: WritingState;
  reservedPaise: number;
  costPaise: number | null;
  reply: WritingReply | null;
  droppedFields: ListingSuggestField[];
  contactStripped: boolean;
  createdAt: Date;
}

const SELECT = {
  id: true,
  idempotencyKey: true,
  orgId: true,
  subjectKey: true,
  modelId: true,
  state: true,
  reservedPaise: true,
  costPaise: true,
  reply: true,
  droppedFields: true,
  contactStripped: true,
  createdAt: true,
} satisfies Prisma.WritingSelect;

type Selected = Prisma.WritingGetPayload<{ select: typeof SELECT }>;

const toRow = (row: Selected): WritingRow => ({
  ...row,
  reply: (row.reply as WritingReply | null) ?? null,
  droppedFields: row.droppedFields as ListingSuggestField[],
});

export interface ReserveInput {
  idempotencyKey: string;
  purpose: string;
  orgId: string;
  subjectKey: string;
  attempt: number;
  modelId: string;
  tier: string;
  promptVersion: string;
  reservedPaise: number;
  rateDay: Date;
}

/** A reply that arrived, whatever became of it after: its usage is what it cost. */
export interface SettleInput {
  state: typeof WritingState.DONE | typeof WritingState.PARTLY_DROPPED | typeof WritingState.DROPPED;
  /** The model that answered, which may be a fallback of the one reserved for. */
  modelId: string;
  usage: WritingUsage;
  costMicroUsd: number;
  costPaise: number;
  reply: WritingReply;
  droppedFields: ListingSuggestField[];
  contactStripped: boolean;
  latencyMs: number;
}

/** A call that ended without a usable reply. Cost stays null, so the reservation is what counts (trd D9). */
export interface FailInput {
  state: typeof WritingState.REFUSED | typeof WritingState.FAILED | typeof WritingState.UNKNOWN;
  modelId: string;
  error: string;
  latencyMs: number;
  /** Known when the provider answered (a refusal, a reply cut short) and was billed for it. */
  usage?: WritingUsage;
  costMicroUsd?: number;
  costPaise?: number;
}

/** States a call may still be settled from: only its own reservation. */
const OPEN = { state: WritingState.RESERVED } as const;

export class WritingRepository {
  async findByKey(idempotencyKey: string, tx: Prisma.TransactionClient = prisma): Promise<WritingRow | null> {
    const row = await tx.writing.findUnique({ where: { idempotencyKey }, select: SELECT });
    return row ? toRow(row) : null;
  }

  /** Of these ids, the rows that hold a usable reply for this shop's subject; any other row is not one a mark may name. */
  async settledAmong(ids: readonly string[], orgId: string, subjectKey: string): Promise<Set<string>> {
    const rows = await prisma.writing.findMany({
      where: { id: { in: [...ids] }, orgId, subjectKey, state: { in: [WritingState.DONE, WritingState.PARTLY_DROPPED] } },
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id));
  }

  /** The stored replies of these rows, for this shop only and only the usable ones (an outcome compares a field with the reply its mark names). */
  async repliesAmong(ids: readonly string[], orgId: string): Promise<Map<string, ListingSuggestion>> {
    const rows = await prisma.writing.findMany({
      where: { id: { in: [...ids] }, orgId, state: { in: [WritingState.DONE, WritingState.PARTLY_DROPPED] } },
      select: { id: true, reply: true },
    });
    return new Map(rows.map((row) => [row.id, suggestionOf(row.reply)]));
  }

  /** The reply of a settled, usable row under this key, for this shop's rows only. */
  async usableReplyByKey(idempotencyKey: string, orgId: string): Promise<unknown | null> {
    const row = await prisma.writing.findFirst({ where: { idempotencyKey, orgId, purpose: WRITING_PURPOSE.CHAT_READ, state: { in: [WritingState.DONE, WritingState.PARTLY_DROPPED] } }, select: { reply: true } });
    return row?.reply ?? null;
  }

  /** How many calls of this purpose a subject has made: the next attempt number, which only server code assigns (trd D12). */
  async countFor(orgId: string, subjectKey: string, purpose: string): Promise<number> {
    return await prisma.writing.count({ where: { orgId, subjectKey, purpose } });
  }

  async findById(id: string): Promise<WritingRow | null> {
    const row = await prisma.writing.findUnique({ where: { id }, select: SELECT });
    return row ? toRow(row) : null;
  }

  /**
   * The RESERVED row for this key, made if absent; inside the caller's transaction when it holds the
   * spend guard's lock (trd D9). A row already there is returned as it stands, so the caller can
   * tell a replay from a first call by its state.
   */
  async reserve(input: ReserveInput, tx: Prisma.TransactionClient = prisma): Promise<{ row: WritingRow; created: boolean }> {
    const existing = await tx.writing.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: SELECT });
    if (existing) return { row: toRow(existing), created: false };
    try {
      const row = await tx.writing.create({ data: { ...input, state: WritingState.RESERVED }, select: SELECT });
      return { row: toRow(row), created: true };
    } catch (error) {
      // Two first calls raced: outside a transaction the loser reads the winner's row. Inside one the
      // transaction is already aborted, and the guard's per-shop lock means this cannot happen there.
      const raced = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
      const winner = raced && tx === prisma ? await this.findByKey(input.idempotencyKey) : null;
      if (winner) return { row: winner, created: false };
      throw error;
    }
  }

  /**
   * What writing spent in a window, every shop's and this shop's, each call once: its settled cost,
   * or its reservation while it has none (trd D9). Inside the guard's transaction.
   */
  async spendPaise(
    window: { start: Date; end: Date },
    orgId: string,
    tx: Prisma.TransactionClient = prisma,
  ): Promise<{ platform: number; shop: number }> {
    const [row] = await tx.$queryRaw<{ platform: bigint; shop: bigint }[]>`
      SELECT COALESCE(SUM(COALESCE("costPaise", "reservedPaise")), 0) AS platform,
             COALESCE(SUM(COALESCE("costPaise", "reservedPaise")) FILTER (WHERE "orgId" = ${orgId}), 0) AS shop
      FROM "Writing"
      WHERE "createdAt" >= ${window.start} AND "createdAt" < ${window.end}`;
    return { platform: Number(row?.platform ?? 0), shop: Number(row?.shop ?? 0) };
  }

  async settle(id: string, input: SettleInput): Promise<boolean> {
    const { count } = await prisma.writing.updateMany({
      where: { id, ...OPEN },
      data: {
        state: input.state,
        modelId: input.modelId,
        inputTokens: input.usage.inputTokens,
        outputTokens: input.usage.outputTokens,
        thinkingTokens: input.usage.thinkingTokens,
        costMicroUsd: input.costMicroUsd,
        costPaise: input.costPaise,
        reply: input.reply as Prisma.InputJsonValue,
        droppedFields: input.droppedFields,
        contactStripped: input.contactStripped,
        latencyMs: input.latencyMs,
        settledAt: new Date(),
      },
    });
    return count === 1;
  }

  /**
   * A reservation that will never be used, settled to nothing so the guard stops counting it (voice-input D5): a note whose
   * recording never arrived or was refused. Only from RESERVED; a call already settled keeps its cost. Inside the caller's
   * transaction when the note's own row moves with it.
   */
  async release(id: string, modelId: string, reason: string, tx: Prisma.TransactionClient = prisma): Promise<boolean> {
    const { count } = await tx.writing.updateMany({
      where: { id, ...OPEN },
      data: { state: WritingState.FAILED, modelId, error: reason.slice(0, 500), latencyMs: 0, costMicroUsd: 0, costPaise: 0, settledAt: new Date() },
    });
    return count === 1;
  }

  /** What was said is not kept in the ledger once delivered (voice-input D6): the cost and tokens stay, the reply goes. */
  async clearReply(id: string, tx: Prisma.TransactionClient = prisma): Promise<void> {
    await tx.writing.updateMany({ where: { id }, data: { reply: Prisma.DbNull } });
  }

  /**
   * A used video read's ledger row, filed under the product it was used on (video-input D6): a mark names a settled reply of this
   * product's own subject (`settledAmong`), and a read's row is made under `video:{readId}`. Only a settled `video_read` row of this
   * shop, so no other purpose's is ever moved; money and key are untouched.
   */
  async adoptBySubject(id: string, orgId: string, subjectKey: string, tx: Prisma.TransactionClient = prisma): Promise<boolean> {
    const { count } = await tx.writing.updateMany({
      where: { id, orgId, purpose: WRITING_PURPOSE.VIDEO_READ, state: { in: [WritingState.DONE, WritingState.PARTLY_DROPPED] } },
      data: { subjectKey },
    });
    return count === 1;
  }

  /** The words a video said are not kept once used (voice-input D6 as for a note): the reply keeps its suggestion, and drops the transcript and the moments' captions. */
  async clearTranscript(id: string, tx: Prisma.TransactionClient = prisma): Promise<void> {
    await tx.$executeRaw`UPDATE "Writing" SET reply = (reply::jsonb - 'transcript'::text) - 'moments'::text WHERE id = ${id} AND reply::jsonb -> 'suggestion' IS NOT NULL`;
  }

  async fail(id: string, input: FailInput): Promise<boolean> {
    const { count } = await prisma.writing.updateMany({
      where: { id, ...OPEN },
      data: {
        state: input.state,
        modelId: input.modelId,
        error: input.error.slice(0, 500),
        latencyMs: input.latencyMs,
        inputTokens: input.usage?.inputTokens,
        outputTokens: input.usage?.outputTokens,
        thinkingTokens: input.usage?.thinkingTokens,
        costMicroUsd: input.costMicroUsd,
        costPaise: input.costPaise,
        settledAt: new Date(),
      },
    });
    return count === 1;
  }
}

export const writingRepository = new WritingRepository();
