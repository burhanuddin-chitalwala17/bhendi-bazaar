import type { Prisma } from "@prisma/client";

/** The one way to reach `AlertGuard` (ADR-0003). */
export const alertGuardRepository = {
  /**
   * Take one of today's `limit` alerts for (kind, product, contact) in one statement, so two pages racing cannot both
   * take the last (demand-alerts D3, Q8). False when the day's are spent.
   */
  async take(tx: Prisma.TransactionClient, key: { kind: string; productId: string; contactId: string; day: string }, limit: number): Promise<boolean> {
    const taken = await tx.$executeRaw`
      INSERT INTO "AlertGuard" ("kind", "productId", "contactId", "day") VALUES (${key.kind}, ${key.productId}, ${key.contactId}, ${key.day})
      ON CONFLICT ("kind", "productId", "contactId", "day") DO UPDATE SET "count" = "AlertGuard"."count" + 1
      WHERE "AlertGuard"."count" < ${limit}`;
    return taken > 0;
  },
};
