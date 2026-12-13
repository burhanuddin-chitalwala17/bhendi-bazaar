import { prisma } from "@server/shared/prisma";

import { CONNECTION_STATE } from "./channel-connection.types";
import { MARKETPLACES, SECRETS, type OrdersCheckRow, type SecretRow } from "./channel-connection.read.repository";
import { STOCK_SYNC } from "./channel-stock.types";
import { SOCIAL_PLATFORM, type SocialPlatform } from "./social/types";

/**
 * Read-only `ChannelConnection` projections for passes over many shops and for routing Meta's events.
 * Every write stays in `channel-connection.repository.ts`, the table's one writer (Invariant 5).
 */
export const connectionPassesRepository = {
  /** What one order check needs of its connection, in one read (inventory-sync D4). */
  async forOrders(id: string): Promise<OrdersCheckRow | null> {
    return await prisma.channelConnection.findUnique({
      where: { id },
      select: {
        id: true, orgId: true, channel: true, state: true, externalAccountId: true, stockSync: true,
        stockSyncChangedAt: true, ordersCursor: true, accessToken: true, accessTokenExpiresAt: true,
      },
    });
  },

  /** Several connections with their sealed tokens, in one read: a batched check's half of `forOrders`. */
  async withTokens(ids: readonly string[]): Promise<OrdersCheckRow[]> {
    if (ids.length === 0) return [];
    return await prisma.channelConnection.findMany({
      where: { id: { in: [...ids] } },
      select: {
        id: true, orgId: true, channel: true, state: true, externalAccountId: true, stockSync: true,
        stockSyncChangedAt: true, ordersCursor: true, accessToken: true, accessTokenExpiresAt: true,
      },
    });
  },

  /** Every connected marketplace account with its sealed token, in one statement: the daily problems look (marketplace-publish Q23). */
  /** Every connected (org, channel), no secrets (setup-requests D5: the daily category raise). */
  async connectedOrgs(): Promise<Array<{ orgId: string; channel: string }>> {
    return await prisma.channelConnection.findMany({ where: { state: CONNECTION_STATE.CONNECTED, channel: { in: MARKETPLACES } }, select: { orgId: true, channel: true } });
  },

  async connectedWithTokens(): Promise<OrdersCheckRow[]> {
    return await prisma.channelConnection.findMany({
      where: { state: CONNECTION_STATE.CONNECTED, channel: { in: MARKETPLACES } },
      select: {
        id: true, orgId: true, channel: true, state: true, externalAccountId: true, stockSync: true,
        stockSyncChangedAt: true, ordersCursor: true, accessToken: true, accessTokenExpiresAt: true,
      },
    });
  },

  /** Connections with stock sync on, for the order check and the daily check (inventory-sync D4, D5). */
  async syncedConnections(): Promise<Array<{ id: string; orgId: string }>> {
    return await prisma.channelConnection.findMany({ where: { state: CONNECTION_STATE.CONNECTED, stockSync: STOCK_SYNC.ON }, select: { id: true, orgId: true } });
  },

  /**
   * The live social connections an event may belong to, by any id Meta routes by: the Instagram
   * account, the WhatsApp phone number or account (meta-foundation D3). One query per delivery.
   */
  async socialRoutes(
    channel: string,
    ids: readonly string[],
  ): Promise<Array<{ id: string; orgId: string; externalAccountId: string | null; externalPhoneId: string | null; externalBusinessId: string | null }>> {
    if (ids.length === 0) return [];
    const list = [...ids];
    return await prisma.channelConnection.findMany({
      where: {
        channel,
        // A failed setup holds no number (connect-whatsapp Q27): its events belong to no shop.
        state: { notIn: [CONNECTION_STATE.DISCONNECTED, CONNECTION_STATE.SETUP_FAILED] },
        OR: [{ externalAccountId: { in: list } }, { externalPhoneId: { in: list } }, { externalBusinessId: { in: list } }],
      },
      select: { id: true, orgId: true, externalAccountId: true, externalPhoneId: true, externalBusinessId: true },
    });
  },

  /** What the WhatsApp setup job needs of its connection, sealed token and PIN included (connect-whatsapp D3). */
  async forSetup(id: string) {
    return await prisma.channelConnection.findUnique({
      where: { id },
      select: {
        id: true, orgId: true, state: true, externalBusinessId: true, externalPhoneId: true, externalAccountKind: true,
        accessToken: true, setupCursor: true, contactSyncStartedAt: true, registeredPinSealed: true, connectedAt: true,
      },
    });
  },

  /** The shop's live WhatsApp number's kind and its one contact sync, for audience's phone-contacts line. */
  async contactSyncOf(orgId: string) {
    return await prisma.channelConnection.findFirst({
      where: { orgId, channel: SOCIAL_PLATFORM.WHATSAPP, state: { notIn: [CONNECTION_STATE.DISCONNECTED, CONNECTION_STATE.SETUP_FAILED] } },
      select: { state: true, externalAccountKind: true, contactSyncStartedAt: true },
    });
  },

  /** Each connection's state, for the hub's "still needs you" (notifications-core D3). */
  async states(ids: readonly string[]): Promise<Array<{ id: string; state: string }>> {
    if (ids.length === 0) return [];
    return await prisma.channelConnection.findMany({ where: { id: { in: [...ids] } }, select: { id: true, state: true } });
  },

  /** What deciding whether sync may start needs (inventory-sync Q28). */
  async syncOf(id: string) {
    return await prisma.channelConnection.findUnique({ where: { id }, select: { id: true, orgId: true, state: true, stockSync: true } });
  },

  /** What the read job needs to act on one connection. */
  async forRead(id: string) {
    return await prisma.channelConnection.findUnique({
      where: { id },
      select: { id: true, orgId: true, channel: true, state: true, externalAccountId: true, externalBusinessId: true, readStartedAt: true },
    });
  },

  /** WhatsApp connections stuck Setting up since before `before`: the daily pass ends them (connect-whatsapp Q27). */
  async setupStuck(before: Date): Promise<Array<{ id: string; orgId: string }>> {
    return await prisma.channelConnection.findMany({
      where: { channel: SOCIAL_PLATFORM.WHATSAPP, state: CONNECTION_STATE.SETTING_UP, connectedAt: { lt: before } },
      select: { id: true, orgId: true },
    });
  },

  /** Every connected account on one social platform with its sealed token: that platform's daily pass (connect-instagram D2). */
  async liveSocial(channel: SocialPlatform): Promise<SecretRow[]> {
    return await prisma.channelConnection.findMany({ where: { channel, state: CONNECTION_STATE.CONNECTED }, select: SECRETS });
  },

};
