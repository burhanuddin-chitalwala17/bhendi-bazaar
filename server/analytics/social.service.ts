import { SOCIAL_PLATFORM } from "@server/channels/channel-connection.types";
import { socialRepository } from "@server/analytics/social.repository";
import { NEEDING_ATTENTION_SHOWN, type AdminSocialOverview } from "@server/analytics/social.types";

const DAY_MS = 24 * 3_600_000;

/** The admin's social overview at `now` (social-home R5, D4): a row per platform, zeros kept. */
export async function adminSocialOverview(now: Date = new Date()): Promise<AdminSocialOverview> {
  const since = new Date(now.getTime() - DAY_MS);
  // Unrouted events are counted per UTC day, so "the last day" is today and yesterday (Q5).
  const c = await socialRepository.adminCounts({ since, sinceDay: since.toISOString().slice(0, 10), shown: NEEDING_ATTENTION_SHOWN });
  return {
    platforms: Object.values(SOCIAL_PLATFORM).map((platform) => ({
      platform,
      connected: c.connected.get(platform) ?? 0,
      needingAttention: { count: c.needing.get(platform) ?? 0, shops: c.shops.get(platform) ?? [] },
      onboarding: null,
      eventsFailing: c.failing.get(platform) ?? 0,
      sendsFailing: platform === SOCIAL_PLATFORM.WHATSAPP ? c.sendsFailing : null,
    })),
    readAt: now.toISOString(),
  };
}
