import type { Prisma } from "@prisma/client";

import { prisma } from "@server/shared/prisma";
import { BULK_OUTCOME, BULK_RUN_ACTION, BULK_RUN_STATE, type BulkItemReason, type BulkOutcome } from "./bulk-publish.types";
import type { CreateMode } from "./platform-listing.types";

/** The one writer of `BulkRun` and `BulkRunItem` (bulk-publish D3). Every change to a run under review names its version. */

type Db = Prisma.TransactionClient | typeof prisma;

const RUN = { id: true, orgId: true, channel: true, connectionId: true, state: true, reviewedVersion: true } as const;
const ITEM = {
  id: true, productId: true, ticked: true, action: true, listingVersion: true, fields: true, productSeenAt: true,
  createMode: true, targetExternalId: true, pageTitle: true, pageChosen: true, outcome: true, reason: true,
} as const;

export type BulkRunRow = Prisma.BulkRunGetPayload<{ select: typeof RUN }>;
export type BulkRunItemRow = Prisma.BulkRunItemGetPayload<{ select: typeof ITEM }>;

export interface NewBulkItem {
  productId: string;
  action: string;
  listingVersion: number | null;
  fields: string[] | null;
  productSeenAt: Date;
}

const ACTIVE = [BULK_RUN_STATE.SUGGESTING, BULK_RUN_STATE.SENDING];
/** Every batch touches its run; one untouched this long stopped (retries spent, a disconnect, Channels lapsed) and is set aside. */
export const BULK_RUN_STALLED_MS = 30 * 60_000;
const alive = () => ({ state: { in: ACTIVE }, updatedAt: { gt: new Date(Date.now() - BULK_RUN_STALLED_MS) } });

export const bulkRunRepository = {
  /** A run still at work (suggesting pages or sending): the page returns to it rather than starting another (R5). */
  async active(orgId: string, channel: string, db: Db = prisma): Promise<BulkRunRow | null> {
    return await db.bulkRun.findFirst({ where: { orgId, channel, ...alive() }, orderBy: { createdAt: "desc" }, select: RUN });
  },

  async latest(orgId: string, channel: string): Promise<BulkRunRow | null> {
    return await prisma.bulkRun.findFirst({ where: { orgId, channel, state: { not: BULK_RUN_STATE.SUPERSEDED } }, orderBy: { createdAt: "desc" }, select: RUN });
  },

  async find(orgId: string, id: string, db: Db = prisma): Promise<BulkRunRow | null> {
    return await db.bulkRun.findFirst({ where: { id, orgId }, select: RUN });
  },

  async byId(id: string): Promise<BulkRunRow | null> {
    return await prisma.bulkRun.findUnique({ where: { id }, select: RUN });
  },

  async items(runId: string, db: Db = prisma): Promise<BulkRunItemRow[]> {
    return await db.bulkRunItem.findMany({ where: { runId }, orderBy: { productId: "asc" }, select: ITEM });
  },

  /**
   * A new run, unless one is still at work, which is answered instead (two taps never start two sends). One under
   * review is set aside, since its counts are older than this one's. Serialised per shop and channel.
   */
  async create(
    data: { orgId: string; channel: string; connectionId: string; state: string },
    items: readonly NewBulkItem[],
    db: Prisma.TransactionClient,
  ): Promise<{ run: BulkRunRow; created: boolean }> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bulk-run:${data.orgId}:${data.channel}`}))`;
    const running = await this.active(data.orgId, data.channel, db);
    if (running) return { run: running, created: false };
    await db.bulkRun.updateMany({ where: { orgId: data.orgId, channel: data.channel, state: { in: [BULK_RUN_STATE.REVIEWING, ...ACTIVE] } }, data: { state: BULK_RUN_STATE.SUPERSEDED } });
    const run = await db.bulkRun.create({ data, select: RUN });
    await db.bulkRunItem.createMany({
      data: items.map((i) => ({ ...i, runId: run.id, fields: i.fields ?? undefined })),
    });
    return { run, created: true };
  },

  /**
   * Moves a run under review on by one version, or answers false when another change got there first;
   * the change itself is written in the same transaction, so a lost race changes nothing.
   */
  async bump(runId: string, version: number, db: Prisma.TransactionClient): Promise<boolean> {
    const { count } = await db.bulkRun.updateMany({
      where: { id: runId, state: BULK_RUN_STATE.REVIEWING, reviewedVersion: version },
      data: { reviewedVersion: { increment: 1 } },
    });
    return count === 1;
  },

  async tick(runId: string, scope: { productIds?: readonly string[]; action?: string }, ticked: boolean, db: Prisma.TransactionClient): Promise<void> {
    await db.bulkRunItem.updateMany({
      where: { runId, ...(scope.productIds ? { productId: { in: [...scope.productIds] } } : {}), ...(scope.action ? { action: scope.action } : {}) },
      data: { ticked },
    });
  },

  async choosePage(runId: string, productId: string, page: { mode: CreateMode; targetExternalId: string | null }, db: Prisma.TransactionClient): Promise<number> {
    const { count } = await db.bulkRunItem.updateMany({
      where: { runId, productId, action: BULK_RUN_ACTION.CREATE },
      data: { createMode: page.mode, targetExternalId: page.targetExternalId, pageTitle: null, pageChosen: true },
    });
    return count;
  },

  async acceptAll(runId: string, db: Prisma.TransactionClient): Promise<void> {
    await db.bulkRunItem.updateMany({ where: { runId, action: BULK_RUN_ACTION.CREATE, createMode: { not: null } }, data: { pageChosen: true } });
  },

  /** Products still waiting for a page suggestion. */
  async unsuggested(runId: string, take: number): Promise<BulkRunItemRow[]> {
    return await prisma.bulkRunItem.findMany({ where: { runId, action: BULK_RUN_ACTION.CREATE, createMode: null }, orderBy: { productId: "asc" }, take, select: ITEM });
  },

  async suggest(itemId: string, page: { mode: CreateMode; targetExternalId: string | null; pageTitle: string | null }): Promise<void> {
    await prisma.bulkRunItem.updateMany({ where: { id: itemId, createMode: null }, data: { createMode: page.mode, targetExternalId: page.targetExternalId, pageTitle: page.pageTitle } });
  },

  /** A batch's heartbeat, so a run at work is told from one that stopped. */
  async touch(runId: string): Promise<void> {
    await prisma.bulkRun.updateMany({ where: { id: runId, state: { in: ACTIVE } }, data: { updatedAt: new Date() } });
  },

  async endSuggesting(runId: string): Promise<void> {
    await prisma.bulkRun.updateMany({ where: { id: runId, state: BULK_RUN_STATE.SUGGESTING }, data: { state: BULK_RUN_STATE.REVIEWING } });
  },

  /** Send's claim (D3): only the version the shop reviewed, and only once. */
  async claimSend(runId: string, version: number, now: Date, db: Prisma.TransactionClient): Promise<boolean> {
    const { count } = await db.bulkRun.updateMany({
      where: { id: runId, state: BULK_RUN_STATE.REVIEWING, reviewedVersion: version },
      data: { state: BULK_RUN_STATE.SENDING, sentAt: now },
    });
    return count === 1;
  },

  /** Ticked products the send has not taken yet, a batch at a time, so an interrupted send resumes where it stopped. */
  async waiting(runId: string, take: number): Promise<BulkRunItemRow[]> {
    return await prisma.bulkRunItem.findMany({ where: { runId, ticked: true, outcome: BULK_OUTCOME.WAITING }, orderBy: { productId: "asc" }, take, select: ITEM });
  },

  /** Written only over a waiting item, so a retried batch never rewrites what an earlier try recorded. */
  async record(runId: string, outcomes: ReadonlyArray<{ productId: string; outcome: BulkOutcome; reason: BulkItemReason | null }>): Promise<void> {
    await prisma.$transaction(
      outcomes.map((o) =>
        prisma.bulkRunItem.updateMany({ where: { runId, productId: o.productId, outcome: BULK_OUTCOME.WAITING }, data: { outcome: o.outcome, reason: o.reason } }),
      ),
    );
  },

  async finishIfDone(runId: string): Promise<boolean> {
    const left = await prisma.bulkRunItem.count({ where: { runId, ticked: true, outcome: BULK_OUTCOME.WAITING } });
    if (left > 0) return false;
    await prisma.bulkRun.updateMany({ where: { id: runId, state: BULK_RUN_STATE.SENDING }, data: { state: BULK_RUN_STATE.DONE } });
    return true;
  },
};
