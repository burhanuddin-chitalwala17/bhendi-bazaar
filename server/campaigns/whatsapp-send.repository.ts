import type { Prisma } from "@prisma/client";

import { prisma } from "@server/shared/prisma";
import { WA_SEND_STATE, type WaFailReason, type WaSendState } from "./campaigns.types";

type Db = Prisma.TransactionClient | typeof prisma;

const SELECT = {
  id: true,
  orgId: true,
  contactId: true,
  purpose: true,
  sourceRef: true,
  templateName: true,
  language: true,
  state: true,
  reason: true,
  estimatePaise: true,
  productIds: true,
} as const;

/** What the send job needs of a row it claimed. */
const JOB = {
  ...SELECT,
  values: true,
  quickReplies: true,
  attempts: true,
  spendMonth: true,
  settledAt: true,
  updatedAt: true,
} as const;
export type WhatsAppSendJobRow = Prisma.WhatsAppSendGetPayload<{ select: typeof JOB }>;

/** States a later status may move a row out of: a status never moves a row back (D2). */
const BEFORE: Record<string, WaSendState[]> = {
  [WA_SEND_STATE.SENT]: [WA_SEND_STATE.CLAIMED, WA_SEND_STATE.UNCERTAIN],
  [WA_SEND_STATE.DELIVERED]: [WA_SEND_STATE.CLAIMED, WA_SEND_STATE.UNCERTAIN, WA_SEND_STATE.SENT],
  [WA_SEND_STATE.READ]: [WA_SEND_STATE.CLAIMED, WA_SEND_STATE.UNCERTAIN, WA_SEND_STATE.SENT, WA_SEND_STATE.DELIVERED],
  [WA_SEND_STATE.FAILED]: [WA_SEND_STATE.CLAIMED, WA_SEND_STATE.UNCERTAIN, WA_SEND_STATE.SENT],
};

export type WhatsAppSendRow = Prisma.WhatsAppSendGetPayload<{ select: typeof SELECT }>;

/** What admission decided for a row: its state, why, and what was reserved in which month. */
export interface Admitted {
  state: WaSendState;
  reason: string | null;
  estimatePaise: number;
  spendMonth: string | null;
  /** The language of the approved template it goes in (R7). */
  language: string;
}

/** The one way to reach `WhatsAppSend` (ADR-0003). */
export const whatsAppSendRepository = {
  /** Whether Meta says the buyer's phone has it (order-updates D3): delivered, or read since. */
  async reached(orgId: string, id: string, db: Db = prisma): Promise<boolean> {
    const row = await db.whatsAppSend.findFirst({ where: { id, orgId }, select: { state: true } });
    return row?.state === WA_SEND_STATE.DELIVERED || row?.state === WA_SEND_STATE.READ;
  },

  /** Queued sends from `sourcePrefix` reserved in `month`, and what Meta settled for them (order-updates R1). */
  async monthOf(orgId: string, sourcePrefix: string, month: string, db: Db = prisma): Promise<{ sent: number; costPaise: number }> {
    const agg = await db.whatsAppSend.aggregate({
      where: { orgId, sourceRef: { startsWith: sourcePrefix }, spendMonth: month },
      _count: { _all: true },
      _sum: { actualPaise: true },
    });
    return { sent: agg._count._all, costPaise: agg._sum.actualPaise ?? 0 };
  },

  /** A source's sends by Meta's status and why they failed, with what Meta settled (whatsapp-campaigns D5). */
  async statusesOf(orgId: string, sourceRef: string): Promise<Array<{ state: string; failReason: string | null; count: number; actualPaise: number }>> {
    const rows = await prisma.whatsAppSend.groupBy({
      by: ["state", "failReason"],
      where: { orgId, sourceRef },
      _count: { _all: true },
      _sum: { actualPaise: true },
    });
    return rows.map((r) => ({ state: r.state, failReason: r.failReason, count: r._count._all, actualPaise: r._sum.actualPaise ?? 0 }));
  },

  /** Which of these sends have left HELD or SKIPPED: a held one Send held released (whatsapp-campaigns D5). */
  async released(orgId: string, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await prisma.whatsAppSend.findMany({
      where: { orgId, id: { in: ids }, state: { notIn: [WA_SEND_STATE.HELD, WA_SEND_STATE.SKIPPED] } },
      select: { id: true },
    });
    return new Set(rows.map((r) => r.id));
  },

  async byKey(orgId: string, idempotencyKey: string, db: Db = prisma): Promise<WhatsAppSendRow | null> {
    return db.whatsAppSend.findUnique({ where: { orgId_idempotencyKey: { orgId, idempotencyKey } }, select: SELECT });
  },

  async create(
    tx: Prisma.TransactionClient,
    send: {
      orgId: string;
      contactId: string;
      templateName: string;
      values: Prisma.InputJsonObject;
      purpose: string;
      sourceRef: string;
      idempotencyKey: string;
      quickReplies: string[];
      productIds: string[];
    } & Admitted,
  ): Promise<WhatsAppSendRow> {
    return tx.whatsAppSend.create({ data: send, select: SELECT });
  },

  /** A shop's held sends, oldest first: Send held releases them in order (D4). */
  async held(orgId: string, take: number, db: Db = prisma): Promise<WhatsAppSendRow[]> {
    return db.whatsAppSend.findMany({
      where: { orgId, state: WA_SEND_STATE.HELD },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take,
      select: SELECT,
    });
  },

  async countHeld(orgId: string, db: Db = prisma): Promise<number> {
    return db.whatsAppSend.count({ where: { orgId, state: WA_SEND_STATE.HELD } });
  },

  /** Held rows counted by purpose: a held row reserves nothing, so its price is estimated from this. */
  async heldByPurpose(orgId: string): Promise<Array<{ purpose: string; count: number }>> {
    const groups = await prisma.whatsAppSend.groupBy({ by: ["purpose"], where: { orgId, state: WA_SEND_STATE.HELD }, _count: { _all: true } });
    return groups.map((g) => ({ purpose: g.purpose, count: g._count._all }));
  },

  /** Moves a held row on; false when another release took it first. */
  async release(tx: Prisma.TransactionClient, id: string, next: Admitted): Promise<boolean> {
    const { count } = await tx.whatsAppSend.updateMany({ where: { id, state: WA_SEND_STATE.HELD }, data: next });
    return count === 1;
  },

  /** HELD → SKIPPED for a message that went another way; false when a release took it first. */
  async withdrawHeld(orgId: string, id: string, reason: string, db: Db = prisma): Promise<boolean> {
    const { count } = await db.whatsAppSend.updateMany({ where: { id, orgId, state: WA_SEND_STATE.HELD }, data: { state: WA_SEND_STATE.SKIPPED, reason } });
    return count === 1;
  },

  async forJob(orgId: string, id: string, db: Db = prisma): Promise<WhatsAppSendJobRow | null> {
    return db.whatsAppSend.findFirst({ where: { id, orgId }, select: JOB });
  },

  /** QUEUED → CLAIMED: the lock the send job holds while it calls Meta; false when another job took it. */
  async claim(id: string, db: Db = prisma): Promise<boolean> {
    const { count } = await db.whatsAppSend.updateMany({ where: { id, state: WA_SEND_STATE.QUEUED }, data: { state: WA_SEND_STATE.CLAIMED } });
    return count === 1;
  },

  /** Meta took it. A status that raced ahead of this answer has already moved the row on, and is kept. */
  async sent(id: string, platformMessageId: string, at: Date): Promise<void> {
    await prisma.whatsAppSend.updateMany({ where: { id, state: WA_SEND_STATE.CLAIMED }, data: { state: WA_SEND_STATE.SENT, platformMessageId, sentAt: at } });
    await prisma.whatsAppSend.updateMany({ where: { id, platformMessageId: null }, data: { platformMessageId } });
  },

  /** Nothing went, and it may be asked again: back to QUEUED with the attempt counted. */
  async requeue(id: string, counted: boolean): Promise<void> {
    await prisma.whatsAppSend.updateMany({
      where: { id, state: WA_SEND_STATE.CLAIMED },
      data: { state: WA_SEND_STATE.QUEUED, ...(counted ? { attempts: { increment: 1 } } : {}) },
    });
  },

  /** Whether it left is unknown (ADR-0090): never sent again; a status, if one comes, settles it. */
  async uncertain(id: string, at: Date): Promise<void> {
    await prisma.whatsAppSend.updateMany({ where: { id, state: WA_SEND_STATE.CLAIMED }, data: { state: WA_SEND_STATE.UNCERTAIN, sentAt: at } });
  },

  /** Moves the row forward to `state`, never back; false when it was already there or past it. */
  async advance(tx: Prisma.TransactionClient, id: string, state: WaSendState, extra: { failReason?: WaFailReason | null; platformMessageId?: string } = {}): Promise<boolean> {
    const { count } = await tx.whatsAppSend.updateMany({
      where: { id, state: { in: BEFORE[state] ?? [] } },
      data: { state, ...(extra.failReason ? { failReason: extra.failReason } : {}) },
    });
    if (extra.platformMessageId) {
      await tx.whatsAppSend.updateMany({ where: { id, platformMessageId: null }, data: { platformMessageId: extra.platformMessageId } });
    }
    return count === 1;
  },

  /** A claimed row that never left: FAILED with why. */
  async fail(tx: Prisma.TransactionClient, id: string, failReason: WaFailReason): Promise<boolean> {
    const { count } = await tx.whatsAppSend.updateMany({ where: { id, state: WA_SEND_STATE.CLAIMED }, data: { state: WA_SEND_STATE.FAILED, failReason } });
    return count === 1;
  },

  /**
   * Marks the row settled at `actualPaise`, once: the caller moves the month's spend only when this
   * answers true, so a status handed twice is counted once (D2).
   */
  async settle(tx: Prisma.TransactionClient, id: string, actualPaise: number, at: Date): Promise<{ spendMonth: string | null; estimatePaise: number; orgId: string } | null> {
    const { count } = await tx.whatsAppSend.updateMany({ where: { id, settledAt: null, spendMonth: { not: null } }, data: { actualPaise, settledAt: at } });
    if (count !== 1) return null;
    return tx.whatsAppSend.findUnique({ where: { id }, select: { spendMonth: true, estimatePaise: true, orgId: true } });
  },
};
