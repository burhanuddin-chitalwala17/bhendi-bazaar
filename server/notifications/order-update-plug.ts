import { audienceService } from "@server/audience/audience.service";
import { ORDER_UPDATE_SOURCE, ORDER_UPDATE_TEMPLATE, SEND_OUTCOME, SEND_PURPOSE, SKIP_REASON, TEMPLATE_LANGUAGE, type DeliverAnswer, type SkipReason } from "@server/campaigns/campaigns.types";
import { adminOrgService } from "@server/catalog/org.service";
import { NotFoundError } from "@server/shared/domain-error";
import { NOTIFICATIONS_COPY } from "./notifications-copy";
import { DELIVERY_CHANNEL, DELIVERY_STATE, MARKETING_SKIP, ORDER_EVENT_KIND, ORDER_UPDATE_FALLBACK_SECONDS, isOrderUpdateKind, type MarketingSkip } from "./notification.types";
import { parcelNoticeData } from "./notice.types";
// Types only: plugs.ts imports the WhatsApp plug, so a value import back would be a load-order cycle.
import type { DeliveryEvent, DeliveryToSend, PlugOutcome } from "./plugs";

export const isOrderUpdateEvent = (e: DeliveryEvent): boolean => isOrderUpdateKind(e.kind);

/** The shop's "Order updates on WhatsApp" switch (D2), read by `emit`. Loaded on use: campaigns reaches channels, which emits here. */
export async function orderUpdatesOn(orgId: string): Promise<boolean> {
  const { messagingSettingsService } = await import("@server/campaigns/messaging-settings.service");
  return (await messagingSettingsService.get(orgId)).orderUpdatesOnWhatsApp;
}

/** Whether Meta delivered the send behind a WhatsApp order update (D3). */
export async function reachedOnWhatsApp(orgId: string, sendId: string): Promise<boolean> {
  const { whatsAppSendService } = await import("@server/campaigns/whatsapp-send.service");
  return whatsAppSendService.reached(orgId, sendId);
}

const SKIPPED: Record<SkipReason, MarketingSkip> = {
  [SKIP_REASON.NOT_OPTED_IN]: MARKETING_SKIP.NOT_OPTED_IN,
  [SKIP_REASON.STOPPED]: MARKETING_SKIP.STOPPED,
  [SKIP_REASON.NO_CHANNEL]: MARKETING_SKIP.NO_CHANNEL,
  [SKIP_REASON.NO_TEMPLATE]: MARKETING_SKIP.NO_CHANNEL,
  [SKIP_REASON.FELL_TO_EMAIL]: MARKETING_SKIP.SPEND_LIMIT,
  // A utility send skips the how-often rule (R5); kept so the table stays total.
  [SKIP_REASON.HOW_OFTEN]: MARKETING_SKIP.OVER_LIMIT,
  // Only a first offer is skipped so (audience Q33); kept so the table stays total.
  [SKIP_REASON.ALREADY_OFFERED]: MARKETING_SKIP.NOT_OPTED_IN,
  // Only a send naming products is skipped so (whatsapp-sending Q32); kept so the table stays total.
  [SKIP_REASON.NO_PRODUCTS]: MARKETING_SKIP.NO_CHANNEL,
};

/** The order code and shop name the starter's blanks take (Q8): a parcel notice holds both; confirmed reads them. */
async function blanksOf(event: DeliveryEvent): Promise<{ code: string; shop: string } | null> {
  const parcel = parcelNoticeData.safeParse(event.facts);
  if (parcel.success) return { code: parcel.data.orderCode, shop: parcel.data.shopName };
  const orderId = (event.facts as Record<string, unknown>).orderId;
  if (typeof orderId !== "string") return null;
  // Loaded on send: checkout's order read reaches catalog and identity at import.
  const { orderReceiptService } = await import("@server/checkout/order-receipt.service");
  const [code, org] = await Promise.all([orderReceiptService.codeOf(orderId), adminOrgService.summariesFor([event.orgId])]);
  return code && org[0] ? { code, shop: org[0].name } : null;
}

/**
 * Confirmed, shipped or delivered on WhatsApp, in the shop's approved order-update starter (order-updates D3, R2, R5):
 * purpose UTILITY, so how-often never applies and spend does. Whatever stops it falls to email; a send Meta took is
 * checked again in 15 minutes. Confirmed has no email of its own: the receipt already told the buyer (Q8).
 */
export async function sendOrderUpdate(delivery: DeliveryToSend): Promise<PlugOutcome> {
  const { event } = delivery;
  const fallBackTo = event.kind === ORDER_EVENT_KIND.CONFIRMED ? undefined : DELIVERY_CHANNEL.EMAIL;
  const skip = (reason: MarketingSkip): PlugOutcome => ({ state: DELIVERY_STATE.SKIPPED, reason, fallBackTo });
  // Turned off since the event was written: email, as with it off (D4).
  if (!(await orderUpdatesOn(event.orgId))) return skip(MARKETING_SKIP.NO_CHANNEL);
  // The recipient is the buyer's email, as their order holds it; their contact is found, never made.
  const contact = await audienceService.contactByEmail(event.orgId, delivery.recipientId);
  if (!contact) return skip(MARKETING_SKIP.NOT_OPTED_IN);
  const blanks = await blanksOf(event);
  if (!blanks) return skip(MARKETING_SKIP.NO_MESSAGE);
  // Loaded on send: campaigns reaches channels, which emits through this hub.
  const { whatsAppSendService } = await import("@server/campaigns/whatsapp-send.service");
  const ask = () =>
    whatsAppSendService.deliverByWhatsApp({
      orgId: event.orgId,
      contactId: contact.id,
      template: { name: ORDER_UPDATE_TEMPLATE, language: TEMPLATE_LANGUAGE.EN },
      values: { customer_name: contact.name?.trim() || NOTIFICATIONS_COPY.orderUpdate.buyer, product: blanks.code, shop_name: blanks.shop },
      purpose: SEND_PURPOSE.UTILITY,
      sourceRef: `${ORDER_UPDATE_SOURCE}delivery:${delivery.id}`,
      idempotencyKey: `delivery-${delivery.id}`,
    });
  let answer: DeliverAnswer;
  try {
    answer = await ask();
    // At the spending limit updates go by email (ux.md); withdrawn so Send held never repeats it.
    if (answer.outcome === SEND_OUTCOME.HELD) {
      if (await whatsAppSendService.withdrawHeld(event.orgId, answer.sendId)) return skip(MARKETING_SKIP.SPEND_LIMIT);
      answer = await ask();
    }
  } catch (error) {
    if (error instanceof NotFoundError) return skip(MARKETING_SKIP.NOT_SHOP_CONTACT);
    throw error;
  }
  if (answer.outcome === SEND_OUTCOME.SENT_QUEUED) {
    return { state: DELIVERY_STATE.SENT, providerId: answer.sendId, ...(fallBackTo ? { checkAfterSeconds: ORDER_UPDATE_FALLBACK_SECONDS } : {}) };
  }
  if (answer.outcome === SEND_OUTCOME.HELD) return skip(MARKETING_SKIP.SPEND_LIMIT);
  return skip(SKIPPED[answer.reason]);
}
