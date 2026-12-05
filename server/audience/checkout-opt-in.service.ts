import type { CheckoutOptInPayload } from "@server/shared/jobs/checkout-opt-in.job";
import { normalizePhone } from "@server/shared/phone";
import { prisma } from "@server/shared/prisma";
import { audienceService } from "./audience.service";
import { consentRepository } from "./consent.repository";
import { contactRepository } from "./contact.repository";
import { isE164, phoneHash } from "./phone-hash";
import { FORGET_LOCK_TIMEOUT_MS, stopMarkerRepository } from "./stop-marker.repository";
import { CONSENT_CHANNEL, CONSENT_SOURCE, PLATFORM_SENDER, type ConsentChannel } from "./consent.types";

/**
 * A ticked checkout box on a paid order (audience D1, Q8): each shop in the order and Bhendi Bazaar, on
 * WhatsApp and email. One transaction, so a retried job finds all or nothing. A STOP sent since the
 * tick outranks the box, so a late or replayed job never undoes one; otherwise a repeat finds the state held.
 */
async function record(payload: CheckoutOptInPayload): Promise<number> {
  const phoneE164 = payload.phone ? normalizePhone(payload.phone) : null;
  const email = payload.email?.trim().toLowerCase() || null;
  const channels: ConsentChannel[] = [...(phoneE164 ? [CONSENT_CHANNEL.WHATSAPP] : []), ...(email ? [CONSENT_CHANNEL.EMAIL] : [])];
  if (!channels.length) return 0;
  const tickedAt = new Date(payload.tickedAt);

  return prisma.$transaction(async (tx) => {
    await stopMarkerRepository.holdAgainstForget(tx, "shared");
    // A deletion request since the tick is the person's newer word; an older one the tick outranks (Q27, Q38).
    if (phoneE164 && isE164(phoneE164) && (await stopMarkerRepository.leftSince(tx, phoneHash(phoneE164), tickedAt))) return 0;
    let changed = 0;
    for (const orgId of payload.shops) {
      const contact = await contactRepository.forOrder(orgId, { phoneE164, email, name: payload.name }, tx);
      for (const sender of [orgId, PLATFORM_SENDER]) {
        for (const channel of channels) {
          await consentRepository.lock(tx, contact.id, sender, channel);
          if (await consentRepository.stoppedSince(tx, contact.id, sender, channel, tickedAt)) continue;
          const evidence = { orderId: payload.orderId, version: payload.version };
          const result = await audienceService.recordOptIn({ sender, contactId: contact.id, channel, source: CONSENT_SOURCE.CHECKOUT_BOX, evidence }, tx);
          if (result.changed) changed++;
        }
      }
    }
    return changed;
  }, { timeout: FORGET_LOCK_TIMEOUT_MS });
}

export const checkoutOptInService = { record };
