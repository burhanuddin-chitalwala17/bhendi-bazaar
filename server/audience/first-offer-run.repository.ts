import type { Prisma } from "@prisma/client";

import { prisma } from "@server/shared/prisma";
import { FIRST_OFFER_STATE } from "./first-offer.types";

type Db = Prisma.TransactionClient | typeof prisma;

const SELECT = {
  id: true,
  orgId: true,
  productId: true,
  productName: true,
  state: true,
  total: true,
  sent: true,
  day: true,
  sentToday: true,
  startedAt: true,
  finishedAt: true,
} as const;
export type FirstOfferRunRow = Prisma.FirstOfferRunGetPayload<{ select: typeof SELECT }>;

/** The one repository of `FirstOfferRun` (ADR-0003). */
export const firstOfferRunRepository = {
  /** A unique violation on the one-running index means the shop already has one going. */
  async create(
    tx: Prisma.TransactionClient,
    run: { orgId: string; productId: string; productName: string; total: number; day: string; startedById: string },
  ): Promise<FirstOfferRunRow> {
    return tx.firstOfferRun.create({ data: run, select: SELECT });
  },

  async find(orgId: string, id: string, db: Db = prisma): Promise<FirstOfferRunRow | null> {
    return db.firstOfferRun.findFirst({ where: { id, orgId }, select: SELECT });
  },

  async latest(orgId: string, db: Db = prisma): Promise<FirstOfferRunRow | null> {
    return db.firstOfferRun.findFirst({ where: { orgId }, orderBy: [{ startedAt: "desc" }, { id: "desc" }], select: SELECT });
  },

  /**
   * One send's place in today's pace (D5): a new IST day starts its count again, and neither the day's
   * `perDay` nor the run's total is ever passed, by one statement, so two jobs cannot both take the last.
   */
  async reserveSlot(id: string, day: string, perDay: number, db: Db = prisma): Promise<boolean> {
    const count = await db.$executeRaw`
      UPDATE "FirstOfferRun"
      SET "sentToday" = CASE WHEN "day" = ${day} THEN "sentToday" + 1 ELSE 1 END, "day" = ${day}, "sent" = "sent" + 1
      WHERE "id" = ${id} AND "state" = ${FIRST_OFFER_STATE.RUNNING} AND "sent" < "total"
        AND ("day" <> ${day} OR "sentToday" < ${perDay})`;
    return count === 1;
  },

  /** Gives back a place the port did not queue (skipped or held). */
  async releaseSlot(id: string, day: string, db: Db = prisma): Promise<void> {
    await db.$executeRaw`
      UPDATE "FirstOfferRun" SET "sentToday" = "sentToday" - 1, "sent" = "sent" - 1
      WHERE "id" = ${id} AND "day" = ${day} AND "sentToday" > 0 AND "sent" > 0`;
  },

  /** RUNNING → DONE, once. */
  async finish(id: string, at: Date, db: Db = prisma): Promise<boolean> {
    const { count } = await db.firstOfferRun.updateMany({ where: { id, state: FIRST_OFFER_STATE.RUNNING }, data: { state: FIRST_OFFER_STATE.DONE, finishedAt: at } });
    return count === 1;
  },
};
