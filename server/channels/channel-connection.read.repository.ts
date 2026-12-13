import { prisma } from "@server/shared/prisma";

import { CONNECTION_STATE, MARKETPLACE_CHANNELS, type ConnectionChannel, type MarketplaceChannel } from "./channel-connection.types";

/**
 * `ChannelConnection`'s row shapes and the reads of one shop's connection. Read-only: every write is in
 * `channel-connection.repository.ts`, the table's one writer (Invariant 5), which serves these reads too.
 */

export type ConnectionDb = Pick<typeof prisma, "channelConnection" | "$queryRaw">;

const PEOPLE = {
  connectedBy: { select: { name: true, email: true } },
  disconnectedBy: { select: { name: true, email: true } },
} as const;

export interface ConnectionRow {
  id: string;
  orgId: string;
  channel: string;
  state: string;
  externalAccountId: string | null;
  externalBusinessId: string | null;
  /** A WhatsApp connection's phone number id (connect-whatsapp Q10). */
  externalPhoneId: string | null;
  authorizedAt: Date | null;
  connectedAt: Date | null;
  disconnectedAt: Date | null;
  lastCheckedAt: Date | null;
  lastErrorCode: string | null;
  readState: string | null;
  readTotal: number | null;
  readDone: number | null;
  readStartedAt: Date | null;
  readFinishedAt: Date | null;
  readTouchedAt: Date | null;
  readErrorCode: string | null;
  /** inventory-sync D6: off, on or paused, and its times. */
  stockSync: string;
  stockSyncChangedAt: Date | null;
  stockProblem: string | null;
  stockSentAt: Date | null;
  stockCheckedAt: Date | null;
  ordersCursor: string | null;
  /** A social account's card line and message-access facts (connect-instagram D3, D4). */
  externalUsername: string | null;
  externalAccountKind: string | null;
  repliesAskedAt: Date | null;
  firstMessageAt: Date | null;
  messagesOffAt: Date | null;
  /** WhatsApp's number health (connect-whatsapp D5), unparsed: read it with `numberHealth`. */
  healthJson: unknown;
  settleState: string | null;
  connectedBy: { name: string | null; email: string | null } | null;
  disconnectedBy: { name: string | null; email: string | null } | null;
}

export interface SecretRow {
  id: string;
  orgId: string;
  channel: string;
  state: string;
  /** A social connection's account id, which every Instagram call names (connect-instagram D6). */
  externalAccountId: string | null;
  accessToken: string | null;
  accessTokenExpiresAt: Date | null;
  refreshToken: string | null;
  refreshTokenExpiresAt: Date | null;
}

const ROW = {
  id: true,
  orgId: true,
  channel: true,
  state: true,
  externalAccountId: true,
  externalBusinessId: true,
  externalPhoneId: true,
  authorizedAt: true,
  connectedAt: true,
  disconnectedAt: true,
  lastCheckedAt: true,
  lastErrorCode: true,
  readState: true,
  readTotal: true,
  readDone: true,
  readStartedAt: true,
  readFinishedAt: true,
  readTouchedAt: true,
  readErrorCode: true,
  stockSync: true,
  stockSyncChangedAt: true,
  stockProblem: true,
  stockSentAt: true,
  stockCheckedAt: true,
  ordersCursor: true,
  externalUsername: true,
  externalAccountKind: true,
  repliesAskedAt: true,
  firstMessageAt: true,
  messagesOffAt: true,
  healthJson: true,
  settleState: true,
  ...PEOPLE,
} as const;

export const SECRETS = {
  id: true,
  orgId: true,
  channel: true,
  state: true,
  externalAccountId: true,
  accessToken: true,
  accessTokenExpiresAt: true,
  refreshToken: true,
  refreshTokenExpiresAt: true,
} as const;

export interface SealedGrant {
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date | null;
}

/** What an order check needs of a connection: its state, where to read from, and its sealed token. */
export interface OrdersCheckRow {
  id: string;
  orgId: string;
  channel: string;
  state: string;
  externalAccountId: string | null;
  stockSync: string;
  stockSyncChangedAt: Date | null;
  ordersCursor: string | null;
  accessToken: string | null;
  accessTokenExpiresAt: Date | null;
}

/** The passes over every shop that call a marketplace read these only; a social row has no marketplace provider. */
export const MARKETPLACES: string[] = [...MARKETPLACE_CHANNELS];

export const connectionReads = {
  async forOrg(orgId: string): Promise<ConnectionRow[]> {
    return await prisma.channelConnection.findMany({ where: { orgId }, select: ROW });
  },

  async byId(id: string): Promise<ConnectionRow | null> {
    return await prisma.channelConnection.findUnique({ where: { id }, select: ROW });
  },

  async find(orgId: string, channel: ConnectionChannel, db: ConnectionDb = prisma): Promise<ConnectionRow | null> {
    return await db.channelConnection.findUnique({
      where: { orgId_channel: { orgId, channel } },
      select: ROW,
    });
  },

  /** Another shop's live connection to this marketplace account, if any (D9). */
  async liveElsewhere(
    channel: ConnectionChannel,
    externalAccountId: string,
    orgId: string,
    db: ConnectionDb = prisma,
  ): Promise<boolean> {
    const found = await db.channelConnection.findFirst({
      where: { channel, externalAccountId, orgId: { not: orgId }, state: { not: CONNECTION_STATE.DISCONNECTED } },
      select: { id: true },
    });
    return found !== null;
  },

  /** Shops with a live connection to a marketplace, for its cap (R10). */
  async countLive(channel: MarketplaceChannel): Promise<number> {
    return await prisma.channelConnection.count({
      where: { channel, state: { not: CONNECTION_STATE.DISCONNECTED } },
    });
  },

  /** A connection's sealed tokens by its id, unlocked: a send reads its token, never renews it. */
  async secretsById(id: string): Promise<SecretRow | null> {
    return await prisma.channelConnection.findUnique({ where: { id }, select: SECRETS });
  },

  async secretsFor(orgId: string, channel: ConnectionChannel): Promise<SecretRow | null> {
    return await prisma.channelConnection.findUnique({
      where: { orgId_channel: { orgId, channel } },
      select: SECRETS,
    });
  },

  /** Every marketplace connection that still holds tokens, for the daily job (D7); social ones have their own pass. */
  async live(): Promise<SecretRow[]> {
    return await prisma.channelConnection.findMany({
      where: { state: { not: CONNECTION_STATE.DISCONNECTED }, channel: { in: MARKETPLACES } },
      select: SECRETS,
    });
  },
};
