import { notificationsService } from "@server/notifications/notifications.service";
import { NOTIFICATION_AUDIENCE, NOTIFICATION_KIND, type EventFacts } from "@server/notifications/notification.types";
import { prisma } from "@server/shared/prisma";
import { channelConnectionRepository, type ConnectionDb } from "./channel-connection.repository";
import { connectionPassesRepository } from "./channel-connection-passes.repository";
import { CONNECTION_STATE, type ConnectionError } from "./channel-connection.types";

/**
 * A social connection turning Needs reconnecting tells every member once (connect-whatsapp R11,
 * notifications-core A1): the state change and the hub's event commit together, so a repeat that
 * changes nothing tells nobody.
 */
export const connectionHealth = {
  /** `mark` is the conditional write; only when it changed a row is the hub told. Answers whether it did. */
  async lost(connectionId: string, reason: ConnectionError, at: Date, mark: (db: ConnectionDb) => Promise<number>): Promise<boolean> {
    const row = await channelConnectionRepository.byId(connectionId);
    if (!row) return false;
    return await prisma.$transaction(async (tx) => {
      if ((await mark(tx)) === 0) return false;
      await notificationsService.emit(tx, {
        kind: NOTIFICATION_KIND.CONNECTION_NEEDS_YOU,
        orgId: row.orgId,
        audience: NOTIFICATION_AUDIENCE.SHOP_MEMBERS,
        facts: { connectionId, platform: row.channel, reason },
        eventKey: `connection-needs-you:${connectionId}:${at.getTime()}`,
      });
      return true;
    });
  },

  /** The hub's "does this still need the shop?": only while the connection still needs reconnecting. */
  async stillNeedsYou(facts: EventFacts[]): Promise<boolean[]> {
    const states = new Map((await connectionPassesRepository.states(facts.map((f) => f.connectionId ?? ""))).map((r) => [r.id, r.state]));
    return facts.map((f) => states.get(f.connectionId ?? "") === CONNECTION_STATE.NEEDS_RECONNECT);
  },
};
