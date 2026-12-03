import { channelConnectionRepository } from "./channel-connection.repository";
import { CONNECTION_STATE } from "./channel-connection.types";
import { SOCIAL_PLATFORM } from "./social/types";

/** Whether the shop's WhatsApp number is connected and ready to send (order-updates R1). */
export async function whatsAppReady(orgId: string): Promise<boolean> {
  return (await channelConnectionRepository.find(orgId, SOCIAL_PLATFORM.WHATSAPP))?.state === CONNECTION_STATE.CONNECTED;
}
