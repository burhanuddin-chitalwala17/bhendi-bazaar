import type { SocialPlatform } from "@server/channels/channel-connection.types";

/** The admin's social overview (social-home R5, D4): counts only, never a sealed column (A-D12). */

/** At most this many shops needing attention are named per platform; the count is the whole. */
export const NEEDING_ATTENTION_SHOWN = 20;

export interface SocialShopRef {
  orgId: string;
  name: string;
}

export interface SocialPlatformOverview {
  platform: SocialPlatform;
  connected: number;
  needingAttention: { count: number; shops: SocialShopRef[] };
  /** Meta's weekly onboarding limit; null until connect-whatsapp counts it (Q2). */
  onboarding: { used: number; limit: number } | null;
  /** Dead events and events for no connected account, in the last day (Q5). */
  eventsFailing: number;
  /** WhatsApp only: sends failed or never answered in the last day (Q4). */
  sendsFailing: number | null;
}

export interface AdminSocialOverview {
  platforms: SocialPlatformOverview[];
  readAt: string;
}
