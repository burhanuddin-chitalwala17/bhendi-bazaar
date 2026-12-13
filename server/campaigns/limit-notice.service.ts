import { notificationsService } from "@server/notifications/notifications.service";
import { NOTIFICATION_AUDIENCE, NOTIFICATION_KIND, type EventFacts } from "@server/notifications/notification.types";
import { prisma } from "@server/shared/prisma";
import { istMonth } from "./messaging-rules";
import { MESSAGE_CATEGORY } from "./campaigns.types";
import { estimatePaise } from "./rates";
import { whatsAppSendService } from "./whatsapp-send.service";

/** Telling the shop it reached its monthly spending limit, once an IST month (whatsapp-sending D4, hub-marketing Q5). */
export const limitNoticeService = {
  /** `campaigns.limit-notice`: the hub's event is keyed by the month, so a retried job tells no one twice. */
  async tell(orgId: string, month: string): Promise<void> {
    await prisma.$transaction((tx) =>
      notificationsService.emit(tx, {
        kind: NOTIFICATION_KIND.SPENDING_LIMIT,
        orgId,
        audience: NOTIFICATION_AUDIENCE.SHOP_MEMBERS,
        facts: { orgId, month },
        eventKey: `spending-limit:${orgId}:${month}`,
      }),
    );
  },

  /**
   * The hub's "does this still need the shop?": while it is that IST month and the shop is still at its limit, a
   * marketing send would be held, or sends wait held. Not held rows alone: a caller that falls to email withdraws its hold.
   */
  async stillAtLimit(facts: EventFacts[], now: Date = new Date()): Promise<boolean[]> {
    const month = istMonth(now);
    const orgIds = [...new Set(facts.filter((f) => f.month === month && f.orgId).map((f) => f.orgId))];
    const atLimit = new Set<string>();
    for (const orgId of orgIds) {
      const spend = await whatsAppSendService.spendThisMonth(orgId, now);
      const full = spend.limitPaise !== null && spend.spentPaise + spend.reservedPaise + estimatePaise(MESSAGE_CATEGORY.MARKETING) > spend.limitPaise;
      if (full || spend.heldCount > 0) atLimit.add(orgId);
    }
    return facts.map((f) => f.month === month && atLimit.has(f.orgId ?? ""));
  },
};
