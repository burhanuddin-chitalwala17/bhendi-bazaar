import { channelConnectionRepository } from "./channel-connection.repository";
import { CONNECTION_STATE, numberHealth, type NumberQuality } from "./channel-connection.types";
import { SOCIAL_PLATFORM } from "./social/types";

/** Whether the shop's WhatsApp number is connected and ready to send (order-updates R1). */
export async function whatsAppReady(orgId: string): Promise<boolean> {
  return (await channelConnectionRepository.find(orgId, SOCIAL_PLATFORM.WHATSAPP))?.state === CONNECTION_STATE.CONNECTED;
}

/** Whether the number is connected, and Meta's quality rating for it (whatsapp-sending R8, Q13). */
export async function whatsAppStanding(orgId: string): Promise<{ connected: boolean; quality: NumberQuality | null }> {
  const row = await channelConnectionRepository.find(orgId, SOCIAL_PLATFORM.WHATSAPP);
  const connected = row?.state === CONNECTION_STATE.CONNECTED;
  const health = connected ? numberHealth.safeParse(row.healthJson) : null;
  return { connected, quality: health?.success ? health.data.quality : null };
}
