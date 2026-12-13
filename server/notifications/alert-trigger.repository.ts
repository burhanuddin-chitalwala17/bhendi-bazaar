import { prisma } from "@server/shared/prisma";

/** The one way to reach `AlertTrigger` (ADR-0003). */
export const alertTriggerRepository = {
  /** A redelivered trigger keeps its first row (Q21). */
  async record(rows: ReadonlyArray<{ key: string; orgId: string; alert: string; reach: number }>): Promise<void> {
    if (rows.length === 0) return;
    await prisma.alertTrigger.createMany({ data: [...rows], skipDuplicates: true });
  },

  /** People each alert's triggers named since `since`, by alert. */
  async reachSince(orgId: string, since: Date): Promise<Map<string, number>> {
    const rows = await prisma.alertTrigger.groupBy({ by: ["alert"], where: { orgId, at: { gte: since } }, _sum: { reach: true } });
    return new Map(rows.map((r) => [r.alert, r._sum.reach ?? 0]));
  },

  async deleteBefore(cutoff: Date): Promise<number> {
    return (await prisma.alertTrigger.deleteMany({ where: { at: { lt: cutoff } } })).count;
  },
};
