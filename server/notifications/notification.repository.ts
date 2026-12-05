import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { DELIVERY_CHANNEL, DELIVERY_STATE, DELIVERY_TIMING, type DeliveryState } from "./notification.types";

type HubDb = Pick<typeof prisma, "notificationEvent" | "delivery">;

/** An event and its deliveries are one aggregate; this is the one repository of both tables (Invariant 5). */
export class NotificationRepository {
  /** Answers true only when this call wrote the event: a repeat key is the same event (R2). */
  async insertEventOnce(data: Prisma.NotificationEventCreateManyInput, tx: HubDb): Promise<boolean> {
    const rows = await tx.notificationEvent.createManyAndReturn({ data: [data], skipDuplicates: true, select: { eventKey: true } });
    return rows.length === 1;
  }

  /** Sent deliveries per kind for one shop since `since` (demand-alerts ux.md "last 30 days"). */
  async sentByKind(orgId: string, kinds: readonly string[], since: Date): Promise<Map<string, number>> {
    const rows = await prisma.notificationEvent.findMany({
      where: { orgId, kind: { in: [...kinds] }, createdAt: { gte: since }, deliveries: { some: { state: DELIVERY_STATE.SENT } } },
      select: { kind: true },
    });
    const counts = new Map<string, number>();
    for (const r of rows) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
    return counts;
  }

  /**
   * One shop's events of these kinds with how each delivery stands, newest first: since `since`, or the last `take`
   * (demand-alerts ux.md "Alert activity", Q19).
   */
  async eventsWithDeliveries(orgId: string, kinds: readonly string[], range: { since?: Date; take?: number; sentOnly?: boolean; recipientIds?: string[] }) {
    const delivery = { ...(range.sentOnly ? { state: DELIVERY_STATE.SENT } : {}), ...(range.recipientIds ? { recipientId: { in: range.recipientIds } } : {}) };
    const filtered = range.sentOnly || range.recipientIds;
    return prisma.notificationEvent.findMany({
      where: { orgId, kind: { in: [...kinds] }, ...(range.since ? { createdAt: { gte: range.since } } : {}), ...(filtered ? { deliveries: { some: delivery } } : {}) },
      select: { eventKey: true, kind: true, facts: true, createdAt: true, deliveries: { where: range.sentOnly ? delivery : {}, select: { recipientId: true, state: true, reason: true, at: true } } },
      orderBy: [{ createdAt: "desc" }, { eventKey: "desc" }],
      ...(range.take ? { take: range.take } : {}),
    });
  }

  async eventExists(eventKey: string, tx: HubDb): Promise<boolean> {
    return (await tx.notificationEvent.count({ where: { eventKey } })) > 0;
  }

  async eventKeysAmong(eventKeys: readonly string[]): Promise<Set<string>> {
    if (eventKeys.length === 0) return new Set();
    const rows = await prisma.notificationEvent.findMany({ where: { eventKey: { in: [...eventKeys] } }, select: { eventKey: true } });
    return new Set(rows.map((r) => r.eventKey));
  }

  /** Answers only the rows this call wrote, so only those are sent (hub Q3). */
  async insertDeliveries(data: Prisma.DeliveryCreateManyInput[], tx: HubDb) {
    if (data.length === 0) return [];
    return tx.delivery.createManyAndReturn({ data, skipDuplicates: true, select: { id: true, timing: true } });
  }

  async findDelivery(id: string) {
    return prisma.delivery.findUnique({
      where: { id },
      select: { id: true, eventKey: true, recipientId: true, channel: true, state: true, providerId: true, event: { select: { kind: true, orgId: true, facts: true } } },
    });
  }

  /** Conditional, so a delivery already settled by a twin job is never written over. */
  async settle(
    id: string,
    from: readonly DeliveryState[],
    to: DeliveryState,
    extra: { reason?: string | null; providerId?: string | null } = {},
    db: HubDb = prisma,
  ) {
    const { count } = await db.delivery.updateMany({
      where: { id, state: { in: [...from] } },
      data: { state: to, at: new Date(), ...extra },
    });
    return count === 1;
  }

  private openBadges(recipientId: string, orgId: string): Prisma.DeliveryWhereInput {
    return { recipientId, channel: DELIVERY_CHANNEL.BADGE, state: DELIVERY_STATE.PENDING, event: { orgId } };
  }

  async countOpenBadges(recipientId: string, orgId: string): Promise<number> {
    return prisma.delivery.count({ where: this.openBadges(recipientId, orgId) });
  }

  async listOpenBadges(recipientId: string, orgId: string) {
    return prisma.delivery.findMany({
      where: this.openBadges(recipientId, orgId),
      orderBy: [{ at: "desc" }, { id: "desc" }],
      select: { id: true, eventKey: true, at: true, event: { select: { kind: true, facts: true } } },
    });
  }

  /** The parcel notices each parcel has had, for the admin's not-packed list (D6). */
  async listParcelKinds(shipmentIds: string[]) {
    if (shipmentIds.length === 0) return [];
    return prisma.notificationEvent.findMany({
      where: { shipmentId: { in: shipmentIds } },
      select: { shipmentId: true, kind: true, createdAt: true },
    });
  }

  /** Badge items whose subject no longer needs the shop leave the list (D3). */
  async supersedeBadges(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    const { count } = await prisma.delivery.updateMany({
      where: { id: { in: ids }, state: DELIVERY_STATE.PENDING },
      data: { state: DELIVERY_STATE.SUPERSEDED, at: new Date() },
    });
    return count;
  }

  /** What waits for the morning email, written before `before` (D4); the partial index answers it. */
  async listPendingDigest(before: Date) {
    return prisma.delivery.findMany({
      where: { timing: DELIVERY_TIMING.DIGEST, state: DELIVERY_STATE.PENDING, event: { createdAt: { lt: before } } },
      orderBy: [{ at: "asc" }, { id: "asc" }],
      select: { id: true, recipientId: true, at: true, event: { select: { kind: true, orgId: true, facts: true } } },
    });
  }

  /** Settle several rows at once, each only from a state it may leave, as `settle` does for one. */
  async settleMany(ids: string[], from: readonly DeliveryState[], to: DeliveryState, extra: { reason?: string | null; providerId?: string | null } = {}) {
    if (ids.length === 0) return 0;
    const { count } = await prisma.delivery.updateMany({
      where: { id: { in: ids }, state: { in: [...from] } },
      data: { state: to, at: new Date(), ...extra },
    });
    return count;
  }

  /**
   * Delete up to `batch` events written before `cutoff`, their deliveries with them (cascade), by the
   * indexed `createdAt` (Q7, social-selling D15). Answers how many events went.
   */
  async deleteEventsBefore(cutoff: Date, batch: number): Promise<number> {
    return prisma.$executeRaw`
      DELETE FROM "NotificationEvent" WHERE "eventKey" IN (
        SELECT "eventKey" FROM "NotificationEvent" WHERE "createdAt" < ${cutoff} ORDER BY "createdAt" LIMIT ${batch}
      )`;
  }
}

export const notificationRepository = new NotificationRepository();
