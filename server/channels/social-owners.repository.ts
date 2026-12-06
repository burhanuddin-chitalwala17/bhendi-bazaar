import { prisma } from "@server/shared/prisma";
import { CONNECTION_STATE, REMOVAL_REASONS } from "./channel-connection.types";
import { SOCIAL_PLATFORM } from "./social/types";

/** A read of `ChannelConnection` for the sinks: which shop holds each social connection. Writes stay in `channel-connection.repository`. */

const OWNER = { id: true, orgId: true, channel: true, state: true, externalAccountId: true, externalPhoneId: true, externalBusinessId: true } as const;

export const socialOwnersRepository = {
  async of(ids: readonly string[]) {
    if (ids.length === 0) return [];
    return await prisma.channelConnection.findMany({ where: { id: { in: [...ids] } }, select: OWNER });
  },

  /** A shop's social connections, whatever their state: the inbox's tabs (inbox-core R1). */
  async forOrg(orgId: string) {
    return await prisma.channelConnection.findMany({
      where: { orgId, channel: { in: Object.values(SOCIAL_PLATFORM) } },
      select: { channel: true, state: true, externalUsername: true },
      orderBy: { channel: "asc" },
    });
  },

  /**
   * Social connections disconnected, or removed by the platform (still Needs reconnecting), on or before
   * `before`; or connected (to whichever account) on or before it.
   */
  async settledBefore(before: Date) {
    return await prisma.channelConnection.findMany({
      where: {
        channel: { in: Object.values(SOCIAL_PLATFORM) },
        OR: [
          { state: CONNECTION_STATE.DISCONNECTED, disconnectedAt: { lte: before } },
          { state: CONNECTION_STATE.NEEDS_RECONNECT, lastErrorCode: { in: [...REMOVAL_REASONS] }, lastErrorAt: { lte: before } },
          { state: { not: CONNECTION_STATE.DISCONNECTED }, connectedAt: { lte: before } },
        ],
      },
      select: { ...OWNER, lastErrorCode: true, lastErrorAt: true },
      orderBy: { id: "asc" },
    });
  },
};
