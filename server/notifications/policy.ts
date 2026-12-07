import {
  DELIVERY_CHANNEL,
  DELIVERY_TIMING,
  NOTIFICATION_KIND,
  ORDER_EVENT_KIND,
  type DeliveryChannel,
  type DeliveryTiming,
  type HubKind,
  type NotificationKind,
  type OrderEventKind,
  isMarketingKind,
  isOrderEventKind,
  isOrderUpdateKind,
  isParcelKind,
} from "./notification.types";

export interface DeliveryStep {
  channel: DeliveryChannel;
  timing: DeliveryTiming;
}

const badge: DeliveryStep = { channel: DELIVERY_CHANNEL.BADGE, timing: DELIVERY_TIMING.BADGE };
const atOnce: DeliveryStep = { channel: DELIVERY_CHANNEL.EMAIL, timing: DELIVERY_TIMING.AT_ONCE };
const digest: DeliveryStep = { channel: DELIVERY_CHANNEL.EMAIL, timing: DELIVERY_TIMING.DIGEST };

/** How each kind reaches a member (notifications-core D2, Q2): only a Status due cannot wait for the morning (R5). */
export const DELIVERY_POLICY: Record<NotificationKind, readonly DeliveryStep[]> = {
  [NOTIFICATION_KIND.POST_DUE]: [badge, atOnce],
  [NOTIFICATION_KIND.CONVERSATION_WAITING]: [badge, digest],
  [NOTIFICATION_KIND.POST_FAILED]: [badge, digest],
  [NOTIFICATION_KIND.CONNECTION_NEEDS_YOU]: [badge, digest],
  [NOTIFICATION_KIND.POST_HELD]: [badge, digest],
  [NOTIFICATION_KIND.SPENDING_LIMIT]: [badge, digest],
};

/** A parcel notice is one email at once to the one address it names, as before the hub (D6). */
const PARCEL_NOTICE: readonly DeliveryStep[] = [atOnce];

/** The receipt is one email at once, whatever the shop's switch (order-updates R4); confirmed has a channel only with the switch on. */
const ORDER_EVENT_POLICY: Record<OrderEventKind, readonly DeliveryStep[]> = {
  [ORDER_EVENT_KIND.RECEIPT]: [atOnce],
  [ORDER_EVENT_KIND.CONFIRMED]: [],
};

/** A marketing message tries WhatsApp first; the plug writes the email step only when WhatsApp cannot go (hub-marketing D1). */
const MARKETING: readonly DeliveryStep[] = [{ channel: DELIVERY_CHANNEL.WHATSAPP, timing: DELIVERY_TIMING.AT_ONCE }];

/** An order update the shop sends on WhatsApp; the plug falls to email when it cannot go (order-updates D3). */
const ORDER_UPDATE_ON_WHATSAPP: readonly DeliveryStep[] = [{ channel: DELIVERY_CHANNEL.WHATSAPP, timing: DELIVERY_TIMING.AT_ONCE }];

/** `orderUpdatesOnWhatsApp` is the shop's switch, read by `emit` for a buyer's order update only (D2, D4). */
export const policyFor = (kind: HubKind, opts: { orderUpdatesOnWhatsApp?: boolean } = {}): readonly DeliveryStep[] => {
  if (opts.orderUpdatesOnWhatsApp && isOrderUpdateKind(kind)) return ORDER_UPDATE_ON_WHATSAPP;
  if (isParcelKind(kind)) return PARCEL_NOTICE;
  if (isOrderEventKind(kind)) return ORDER_EVENT_POLICY[kind];
  if (isMarketingKind(kind)) return MARKETING;
  return DELIVERY_POLICY[kind];
};
