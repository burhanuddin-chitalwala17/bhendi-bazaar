/**
 * What the Channels page and the dashboard banner read (channel-connectors UI approach): the cards
 * and attention from the channels domain, and the shop's storefront path for its own card.
 */

import { channelConnectionService } from "@server/channels/channel-connection.service";
import { whatsappCatalogueView } from "@server/channels/whatsapp-catalogue/catalogue-view.service";
import { metaCallbacksService, type DeletionStatus } from "@server/channels/meta-callbacks.service";
import type { ChannelAttentionDTO, ChannelsOverviewDTO } from "@server/channels/channel-connection.types";
import { storefrontService } from "@server/catalog/storefront.service";
import { messagingSettingsService } from "@server/campaigns/messaging-settings.service";
import { autoReplyService } from "@server/automations/auto-reply.service";
import { appUrl } from "@server/shared/app-url";
import { ROUTES } from "@server/shared/routes";

export interface ChannelsPageData {
  overview: ChannelsOverviewDTO;
  /** `/store/<handle>`, or null when the shop has no handle yet. */
  storePath: string | null;
  /** `<our host>/store/<handle>`, for the card to show. */
  storeLabel: string | null;
}

export const channelsDAL = {
  /** The public deletion-status page (meta-foundation R7): state and dates by reference, nothing else. */
  async dataDeletion(code: string): Promise<DeletionStatus | null> {
    return metaCallbacksService.status(code);
  },

  /** The cards with WhatsApp's checklist ticked from the domains it reads, for the Channels page and Home's card. */
  async overview(orgId: string, now = new Date()): Promise<ChannelsOverviewDTO> {
    // WhatsApp's checklist ticks read other domains (connect-whatsapp Q32); a failed read leaves a step unticked.
    const [limitSet, autoRepliesOn, catalogue] = await Promise.all([
      messagingSettingsService.limitSet(orgId).catch(() => false),
      autoReplyService.settings(orgId).then((s) => s.enabled).catch(() => false),
      // A failed read costs the catalogue line, never the card (ADR-0053).
      whatsappCatalogueView.line(orgId, now).catch(() => null),
    ]);
    return channelConnectionService.overview(orgId, now, { limitSet, autoRepliesOn, catalogue });
  },

  async page(orgId: string): Promise<ChannelsPageData> {
    const [overview, settings] = await Promise.all([
      channelsDAL.overview(orgId),
      storefrontService.getSettings(orgId).catch(() => null),
    ]);
    const storePath = settings?.handle ? ROUTES.store(settings.handle) : null;
    return { overview, storePath, storeLabel: storePath ? `${new URL(appUrl()).host}${storePath}` : null };
  },

  /** The dashboard banner fails alone: a read that throws costs the banner, never the page. */
  async attention(orgId: string): Promise<ChannelAttentionDTO[]> {
    try {
      return (await channelConnectionService.overview(orgId)).attention;
    } catch (error) {
      console.error("[OrgDashboard] channel attention read failed:", error);
      return [];
    }
  },
};
