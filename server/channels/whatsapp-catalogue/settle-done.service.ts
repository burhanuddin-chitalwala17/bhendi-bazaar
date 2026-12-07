import { NotFoundError } from "@server/shared/domain-error";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { prisma } from "@server/shared/prisma";
import { channelConnectionRepository } from "../channel-connection.repository";
import { CONNECTION_STATE, SETTLE_STATE } from "../channel-connection.types";
import { socialPlan } from "../channel-plan";
import { SOCIAL_PLATFORM } from "../social/types";
import { catalogueReplaceSpec } from "./catalogue-sync.job";

export const whatsappSettle = {
  /**
   * Done on the WhatsApp Listings page (whatsapp-catalogue-import D4, Q2): the settle claimed OPEN → PUSHING
   * with the replace job in one transaction, so a second tap queues nothing. `started` false: already handed over.
   */
  async done(orgId: string): Promise<{ started: boolean }> {
    await socialPlan.assert(orgId);
    const row = await channelConnectionRepository.find(orgId, SOCIAL_PLATFORM.WHATSAPP);
    if (!row || row.state !== CONNECTION_STATE.CONNECTED) throw new NotFoundError("WhatsApp connection");
    const started = await prisma.$transaction(async (tx) => {
      if (!(await channelConnectionRepository.moveSettle(row.id, SETTLE_STATE.OPEN, SETTLE_STATE.PUSHING, tx))) return false;
      await enqueue(tx, catalogueReplaceSpec, { orgId, connectionId: row.id });
      return true;
    });
    return { started };
  },

  /**
   * Skip on the card when the catalogue could not be read (import D6, R9): the same hand-over with nothing
   * settled, so our products go to WhatsApp as usual; claimed UNREADABLE → PUSHING once.
   */
  async skip(orgId: string): Promise<{ started: boolean }> {
    await socialPlan.assert(orgId);
    const row = await channelConnectionRepository.find(orgId, SOCIAL_PLATFORM.WHATSAPP);
    if (!row || row.state !== CONNECTION_STATE.CONNECTED) throw new NotFoundError("WhatsApp connection");
    const started = await prisma.$transaction(async (tx) => {
      if (!(await channelConnectionRepository.moveSettle(row.id, SETTLE_STATE.UNREADABLE, SETTLE_STATE.PUSHING, tx))) return false;
      await enqueue(tx, catalogueReplaceSpec, { orgId, connectionId: row.id, skipped: true });
      return true;
    });
    return { started };
  },
};
