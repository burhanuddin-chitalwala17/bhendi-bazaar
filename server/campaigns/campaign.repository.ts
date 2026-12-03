import type { Prisma } from "@prisma/client";

import { prisma, toJsonColumn } from "@server/shared/prisma";
import { CAMPAIGN_STATE, EDITABLE_STATES, type CampaignDraftInput, type CampaignState } from "./campaign.types";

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
  async create(orgId: string, actorId: string, input: CampaignDraftInput): Promise<CampaignRow> {
    return prisma.campaign.create({ data: { orgId, createdById: actorId, ...draftData(input) }, select: SELECT });
  },

  async find(orgId: string, id: string, db: Db = prisma): Promise<CampaignRow | null> {
    return db.campaign.findFirst({ where: { id, orgId }, select: SELECT });
  },

  async list(orgId: string): Promise<CampaignRow[]> {
    return prisma.campaign.findMany({ where: { orgId }, select: SELECT, orderBy: [{ createdAt: "desc" }, { id: "asc" }] });
  },

  /**
   * An edit at the version the shop saw, while it has not started (Q13). A scheduled one returns to DRAFT and
   * loses its snapshot, so it is confirmed again; its queued run carries the old version and ends. Null on a miss.
   */
  async edit(orgId: string, id: string, version: number, input: CampaignDraftInput): Promise<CampaignRow | null> {
    return prisma.$transaction(async (tx) => {
      const { count } = await tx.campaign.updateMany({
        where: { id, orgId, version, state: { in: [...EDITABLE_STATES] } },
        data: { ...draftData(input), state: CAMPAIGN_STATE.DRAFT, confirmedCount: null, estimatePaise: null, scheduledById: null, version: { increment: 1 } },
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
    next: { state: CampaignState; scheduledAt: Date | null; confirmedCount: number; estimatePaise: number; actorId: string; contactIds: string[] },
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

  async countRecipients(campaignId: string, db: Db = prisma): Promise<number> {
    return db.campaignRecipient.count({ where: { campaignId } });
  },
};
