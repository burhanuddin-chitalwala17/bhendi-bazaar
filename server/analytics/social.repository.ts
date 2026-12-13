import { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { CONNECTION_STATE, SOCIAL_PLATFORM } from "@server/channels/channel-connection.types";
import { META_EVENT_STATE } from "@server/channels/meta-event.types";
import { WA_SEND_STATE } from "@server/campaigns/campaigns.types";
import type { SocialShopRef } from "@server/analytics/social.types";

const PLATFORMS = Prisma.join(Object.values(SOCIAL_PLATFORM));
// Q5: a connection needing reconnecting is still the shop's; one that failed setup is not.
const LIVE = Prisma.join([CONNECTION_STATE.CONNECTED, CONNECTION_STATE.NEEDS_RECONNECT, CONNECTION_STATE.SETTING_UP]);
const ATTENTION = Prisma.join([CONNECTION_STATE.NEEDS_RECONNECT, CONNECTION_STATE.SETUP_FAILED]);

export interface SocialCounts {
  connected: Map<string, number>;
  needing: Map<string, number>;
  shops: Map<string, SocialShopRef[]>;
  failing: Map<string, number>;
  sendsFailing: number;
}

const byPlatform = (rows: { platform: string; n: bigint }[]) => new Map(rows.map((r) => [r.platform, Number(r.n)]));

/**
 * The admin's social overview (social-home D4): counts and shop names only. Selects no sealed
 * column, token or payload (A-D12); reads, never writes.
 */
export const socialRepository = {
  async adminCounts(at: { since: Date; sinceDay: string; shown: number }): Promise<SocialCounts> {
    const [connections, shops, dead, unrouted, sends] = await Promise.all([
      prisma.$queryRaw<{ platform: string; connected: bigint; needing: bigint }[]>`
        SELECT channel AS platform,
               COUNT(*) FILTER (WHERE state IN (${LIVE}))::bigint AS connected,
               COUNT(*) FILTER (WHERE state IN (${ATTENTION}))::bigint AS needing
        FROM "ChannelConnection" WHERE channel IN (${PLATFORMS})
        GROUP BY channel`,
      prisma.$queryRaw<{ platform: string; orgId: string; name: string }[]>`
        SELECT platform, "orgId", name FROM (
          SELECT c.channel AS platform, c."orgId", o.name,
                 ROW_NUMBER() OVER (PARTITION BY c.channel ORDER BY c."updatedAt" DESC, c.id) AS rank
          FROM "ChannelConnection" c JOIN "Org" o ON o.id = c."orgId"
          WHERE c.channel IN (${PLATFORMS}) AND c.state IN (${ATTENTION})
        ) ranked
        WHERE rank <= ${at.shown}
        ORDER BY platform, rank`,
      prisma.$queryRaw<{ platform: string; n: bigint }[]>`
        SELECT product AS platform, COUNT(*)::bigint AS n
        FROM "MetaEvent" WHERE state = ${META_EVENT_STATE.DEAD} AND "receivedAt" >= ${at.since}
        GROUP BY product`,
      prisma.$queryRaw<{ platform: string; n: bigint }[]>`
        SELECT product AS platform, COALESCE(SUM(unrouted), 0)::bigint AS n
        FROM "MetaUnroutedCount" WHERE "day" >= ${at.sinceDay}::date
        GROUP BY product`,
      prisma.$queryRaw<{ n: bigint }[]>`
        SELECT COUNT(*)::bigint AS n FROM "WhatsAppSend"
        WHERE state IN (${Prisma.join([WA_SEND_STATE.FAILED, WA_SEND_STATE.UNCERTAIN])}) AND "updatedAt" >= ${at.since}`,
    ]);

    const failing = byPlatform(dead);
    for (const [platform, n] of byPlatform(unrouted)) failing.set(platform, (failing.get(platform) ?? 0) + n);
    const named = new Map<string, SocialShopRef[]>();
    for (const s of shops) named.set(s.platform, [...(named.get(s.platform) ?? []), { orgId: s.orgId, name: s.name }]);

    return {
      connected: new Map(connections.map((r) => [r.platform, Number(r.connected)])),
      needing: new Map(connections.map((r) => [r.platform, Number(r.needing)])),
      shops: named,
      failing,
      sendsFailing: Number(sends[0]?.n ?? 0),
    };
  },
};
