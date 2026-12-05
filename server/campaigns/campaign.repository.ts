import type { Prisma } from "@prisma/client";

import { prisma, toJsonColumn } from "@server/shared/prisma";
import { HELD_REASON } from "./campaigns.types";
import {
  CAMPAIGN_STATE,
  EDITABLE_STATES,
  NOT_SENT_REASON,
  RECIPIENT_STATE,
  type CampaignDraftInput,
  type CampaignState,
  type NotSentReason,
  type RecipientState,
} from "./campaign.types";

type Db = Prisma.TransactionClient | typeof prisma;

const SELECT = {
  id: true,
  orgId: true,
  name: true,
  templateId: true,
  values: true,
  productIds: true,
  listId: true,
  state: true,
  scheduledAt: true,
  confirmedCount: true,
  estimatePaise: true,
  version: true,
  createdById: true,
  scheduledById: true,
  startedById: true,
  stoppedById: true,
  createdAt: true,
} as const;
export type CampaignRow = Prisma.CampaignGetPayload<{ select: typeof SELECT }>;

const draftData = (input: CampaignDraftInput) => ({
  name: input.name,
  templateId: input.templateId,
  values: toJsonColumn(input.values),
  productIds: input.productIds,
  listId: input.listId,
  scheduledAt: input.scheduledAt,
});

/** The one way to reach `Campaign` and its `CampaignRecipient`s (ADR-0003). */
export const campaignRepository = {
  async create(
    orgId: string,
    actorId: string,
    input: CampaignDraftInput,
  ): Promise<CampaignRow> {
    return prisma.campaign.create({
      data: { orgId, createdById: actorId, ...draftData(input) },
      select: SELECT,
    });
  },

  async find(
    orgId: string,
    id: string,
    db: Db = prisma,
  ): Promise<CampaignRow | null> {
    return db.campaign.findFirst({ where: { id, orgId }, select: SELECT });
  },

  async list(orgId: string): Promise<CampaignRow[]> {
    return prisma.campaign.findMany({
      where: { orgId },
      select: SELECT,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
  },

  /**
   * An edit at the version the shop saw, while it has not started (Q13). A scheduled one returns to DRAFT and
   * loses its snapshot, so it is confirmed again; its queued run carries the old version and ends. Null on a miss.
   */
  async edit(
    orgId: string,
    id: string,
    version: number,
    input: CampaignDraftInput,
  ): Promise<CampaignRow | null> {
    return prisma.$transaction(async (tx) => {
      const { count } = await tx.campaign.updateMany({
        where: { id, orgId, version, state: { in: [...EDITABLE_STATES] } },
        data: {
          ...draftData(input),
          state: CAMPAIGN_STATE.DRAFT,
          confirmedCount: null,
          estimatePaise: null,
          scheduledById: null,
          version: { increment: 1 },
        },
      });
      if (count === 0) return null;
      await tx.campaignRecipient.deleteMany({ where: { campaignId: id } });
      return tx.campaign.findFirst({ where: { id, orgId }, select: SELECT });
    });
  },

  /**
   * DRAFT → SCHEDULED or SENDING at the version reviewed, with the recipient snapshot in one statement (D3).
   * False when someone moved it first; nothing is written then.
   */
  async confirm(
    tx: Prisma.TransactionClient,
    orgId: string,
    id: string,
    version: number,
    next: {
      state: CampaignState;
      scheduledAt: Date | null;
      confirmedCount: number;
      estimatePaise: number;
      actorId: string;
      contactIds: string[];
    },
  ): Promise<boolean> {
    const sending = next.state === CAMPAIGN_STATE.SENDING;
    const { count } = await tx.campaign.updateMany({
      where: { id, orgId, version, state: CAMPAIGN_STATE.DRAFT },
      data: {
        state: next.state,
        scheduledAt: next.scheduledAt,
        confirmedCount: next.confirmedCount,
        estimatePaise: next.estimatePaise,
        scheduledById: next.actorId,
        ...(sending ? { startedById: next.actorId } : {}),
        version: { increment: 1 },
      },
    });
    if (count === 0) return false;
    // Only the shop's own contacts: an id from elsewhere is dropped by the join, never inserted.
    await tx.$executeRaw`
      INSERT INTO "CampaignRecipient" ("campaignId", "contactId")
      SELECT ${id}, c."id" FROM "Contact" c WHERE c."orgId" = ${orgId} AND c."id" = ANY(${next.contactIds}::text[])
      ON CONFLICT DO NOTHING`;
    return true;
  },

  /** The report's read (D5): recipients by state and reason, one grouped query on `(campaignId, state)`. */
  async recipientCounts(campaignId: string): Promise<Array<{ state: string; reason: string | null; count: number }>> {
    const rows = await prisma.campaignRecipient.groupBy({ by: ["state", "reason"], where: { campaignId }, _count: { _all: true } });
    return rows.map((r) => ({ state: r.state, reason: r.reason, count: r._count._all }));
  },

  /** Recipients held at the limit, with their kept send (Q21c): Send held may have released it since. */
  async heldSends(campaignId: string): Promise<Array<{ sendId: string; reason: string }>> {
    const rows = await prisma.campaignRecipient.findMany({
      where: { campaignId, state: RECIPIENT_STATE.SKIPPED, reason: { in: Object.values(HELD_REASON) }, sendId: { not: null } },
      select: { sendId: true, reason: true },
    });
    return rows.flatMap((r) => (r.sendId && r.reason ? [{ sendId: r.sendId, reason: r.reason }] : []));
  },

  async countRecipients(campaignId: string, db: Db = prisma): Promise<number> {
    return db.campaignRecipient.count({ where: { campaignId } });
  },

  /** SCHEDULED → SENDING at the version confirmed, its scheduler named as its starter (D4). False on a miss. */
  async start(orgId: string, id: string, version: number): Promise<boolean> {
    const count = await prisma.$executeRaw`
      UPDATE "Campaign" SET "state" = ${CAMPAIGN_STATE.SENDING}, "startedById" = "scheduledById", "updatedAt" = now()
      WHERE "id" = ${id} AND "orgId" = ${orgId} AND "version" = ${version} AND "state" = ${CAMPAIGN_STATE.SCHEDULED}`;
    return count === 1;
  },

  /** SCHEDULED → LATE when its minute passed before `before` (Q13); the shop then sends or cancels it. */
  async markLate(
    orgId: string,
    id: string,
    version: number,
    before: Date,
  ): Promise<boolean> {
    const { count } = await prisma.campaign.updateMany({
      where: {
        id,
        orgId,
        version,
        state: CAMPAIGN_STATE.SCHEDULED,
        scheduledAt: { lt: before },
      },
      data: { state: CAMPAIGN_STATE.LATE },
    });
    return count === 1;
  },

  /** LATE → SENDING by the member who chose Send now (ux.md journey 6). */
  async resumeLate(
    tx: Prisma.TransactionClient,
    orgId: string,
    id: string,
    version: number,
    actorId: string,
  ): Promise<boolean> {
    const { count } = await tx.campaign.updateMany({
      where: { id, orgId, version, state: CAMPAIGN_STATE.LATE },
      data: { state: CAMPAIGN_STATE.SENDING, startedById: actorId },
    });
    return count === 1;
  },

  /**
   * Ends a campaign from one of `from` (stop while sending, cancel before), and marks everyone not yet claimed
   * NOT_SENT, in one transaction (A3). A batch claimed before it still goes; nothing is claimed after it.
   */
  async end(
    orgId: string,
    id: string,
    from: readonly CampaignState[],
    to: CampaignState,
    reason: NotSentReason,
    actorId: string | null,
  ): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const { count } = await tx.campaign.updateMany({
        where: { id, orgId, state: { in: [...from] } },
        data: { state: to, ...(actorId ? { stoppedById: actorId } : {}) },
      });
      if (count === 0) return false;
      await tx.campaignRecipient.updateMany({
        where: { campaignId: id, state: RECIPIENT_STATE.PENDING },
        data: { state: RECIPIENT_STATE.NOT_SENT, reason },
      });
      return true;
    });
  },

  /**
   * Claims the next few PENDING recipients for the send (D4, Q3): → SENT with no send yet, under the campaign's row
   * lock, never more than the room left under `confirmedCount`. A hold keeps its place, as Send held may still send it.
   * Stop and cancel turn PENDING to NOT_SENT, so only a batch already claimed goes after one.
   */
  async claimBatch(campaignId: string, size: number): Promise<string[]> {
    return prisma.$transaction(async (tx) => {
      const [campaign] = await tx.$queryRaw<
        Array<{ confirmedCount: number | null }>
      >`
        SELECT "confirmedCount" FROM "Campaign" WHERE "id" = ${campaignId} FOR UPDATE`;
      if (!campaign) return [];
      const taken = await tx.campaignRecipient.count({
        where: {
          campaignId,
          OR: [
            { state: RECIPIENT_STATE.SENT },
            {
              state: RECIPIENT_STATE.SKIPPED,
              reason: { in: Object.values(HELD_REASON) },
            },
          ],
        },
      });
      const room = Math.max(
        Math.min(size, (campaign.confirmedCount ?? 0) - taken),
        0,
      );
      const rows = await tx.$queryRaw<Array<{ contactId: string }>>`
        UPDATE "CampaignRecipient" SET "state" = ${RECIPIENT_STATE.SENT}, "sendId" = NULL, "reason" = NULL
        WHERE "campaignId" = ${campaignId} AND "state" = ${RECIPIENT_STATE.PENDING} AND "contactId" IN (
          SELECT "contactId" FROM "CampaignRecipient" WHERE "campaignId" = ${campaignId} AND "state" = ${RECIPIENT_STATE.PENDING}
          ORDER BY "contactId" LIMIT ${room})
        RETURNING "contactId"`;
      return rows.map((r) => r.contactId).sort();
    });
  },

  /** A claimed recipient's answer: its send, skipped with why, or NOT_SENT when it never went. */
  async answer(
    campaignId: string,
    contactId: string,
    outcome: {
      state: RecipientState;
      reason: string | null;
      sendId: string | null;
    },
  ): Promise<void> {
    await prisma.campaignRecipient.updateMany({
      where: {
        campaignId,
        contactId,
        state: RECIPIENT_STATE.SENT,
        sendId: null,
      },
      data: outcome,
    });
  },

  /**
   * Claims a crash left unanswered (D4). Read without the lock: two runs may both take one, and the send's
   * idempotency key answers the second with the first's send.
   */
  async unanswered(campaignId: string, take: number): Promise<string[]> {
    const rows = await prisma.campaignRecipient.findMany({
      where: { campaignId, state: RECIPIENT_STATE.SENT, sendId: null },
      select: { contactId: true },
      orderBy: { contactId: "asc" },
      take,
    });
    return rows.map((r) => r.contactId);
  },

  /** SENDING → DONE; anyone left PENDING once the confirmed count went is NOT_SENT (Q3). */
  async finish(orgId: string, id: string): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const { count } = await tx.campaign.updateMany({
        where: { id, orgId, state: CAMPAIGN_STATE.SENDING },
        data: { state: CAMPAIGN_STATE.DONE },
      });
      if (count === 0) return false;
      await tx.campaignRecipient.updateMany({
        where: { campaignId: id, state: RECIPIENT_STATE.PENDING },
        data: {
          state: RECIPIENT_STATE.NOT_SENT,
          reason: NOT_SENT_REASON.CONFIRMED_REACHED,
        },
      });
      return true;
    });
  },
};
