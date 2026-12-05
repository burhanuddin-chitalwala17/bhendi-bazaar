import type { Prisma } from "@prisma/client";

import { prisma } from "@server/shared/prisma";
import type { TouchChannel, TouchCounts } from "./campaigns.types";

type Db = Prisma.TransactionClient | typeof prisma;

/** The one way to reach `MarketingTouch` (ADR-0003; A-D13). */
export const marketingTouchRepository = {
  /** Serialises one buyer's sends from one shop, so the count and the insert cannot race (A-D13). */
  async lock(tx: Prisma.TransactionClient, orgId: string, contactId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`touch:${orgId}`}), hashtext(${contactId}))`;
  },

  async counts(orgId: string, contactId: string, since: { dayStart: Date; weekStart: Date }, db: Db = prisma): Promise<TouchCounts> {
    const [today, week] = await Promise.all([
      db.marketingTouch.count({ where: { orgId, contactId, at: { gte: since.dayStart } } }),
      db.marketingTouch.count({ where: { orgId, contactId, at: { gte: since.weekStart } } }),
    ]);
    return { today, week };
  },

  /**
   * Of these buyers, those already at the shop's how-often rule today or this week: the review's preview (whatsapp-campaigns
   * D2), one grouped read, no lock and no reservation. The send asks again under the lock.
   */
  async atRule(orgId: string, contactIds: readonly string[], since: { dayStart: Date; weekStart: Date }, rule: { day: number; week: number }): Promise<number> {
    if (contactIds.length === 0) return 0;
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM (
        SELECT "contactId" FROM "MarketingTouch"
        WHERE "orgId" = ${orgId} AND "contactId" = ANY(${[...contactIds]}::text[]) AND "at" >= ${since.weekStart}
        GROUP BY "contactId"
        HAVING count(*) FILTER (WHERE "at" >= ${since.dayStart}) >= ${rule.day} OR count(*) >= ${rule.week}
      ) capped`;
    return Number(rows[0]?.n ?? 0);
  },

  /** Whether a touch from this source is already counted: a retried send counts once. */
  async recorded(tx: Prisma.TransactionClient, orgId: string, contactId: string, channel: TouchChannel, sourceRef: string): Promise<boolean> {
    return (await tx.marketingTouch.count({ where: { orgId, contactId, channel, sourceRef } })) > 0;
  },

  /** Call under `lock`, in the transaction that queued the send. */
  async record(tx: Prisma.TransactionClient, touch: { orgId: string; contactId: string; channel: TouchChannel; sourceRef: string; at: Date }): Promise<void> {
    await tx.marketingTouch.create({ data: touch, select: { id: true } });
  },
};
