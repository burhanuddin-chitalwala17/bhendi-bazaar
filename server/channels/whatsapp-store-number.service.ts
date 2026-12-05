import { normalizePhone } from "@server/shared/phone";
import { channelConnectionRepository } from "./channel-connection.repository";
import { CONNECTION_STATE, numberHealth } from "./channel-connection.types";
import { SOCIAL_PLATFORM } from "./social/types";

/**
 * The number a buyer may write to, for the store page's "Get offers on WhatsApp" (audience D2, Q10):
 * E.164 digits without the `+`, as a `wa.me` path takes them, only while the number is connected.
 * The number is the shop's public business line; nothing else of the connection leaves.
 */
export const whatsappStoreNumber = {
  async digitsFor(orgId: string): Promise<string | null> {
    const row = await channelConnectionRepository.find(orgId, SOCIAL_PLATFORM.WHATSAPP);
    if (!row || row.state !== CONNECTION_STATE.CONNECTED) return null;
    const health = numberHealth.safeParse(row.healthJson);
    const e164 = health.success && health.data.displayNumber ? normalizePhone(health.data.displayNumber) : null;
    return e164 ? e164.slice(1) : null;
  },
};
