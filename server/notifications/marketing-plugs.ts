import { audienceService } from "@server/audience/audience.service";
import { CONSENT_CHANNEL } from "@server/audience/consent.types";
import { HELD_REASON, SEND_OUTCOME, SEND_PURPOSE, SKIP_REASON, type DeliverAnswer, type HeldReason, type SkipReason } from "@server/campaigns/campaigns.types";
import { NotFoundError } from "@server/shared/domain-error";
import { marketingMessages } from "./marketing-messages";
import { isOrderUpdateEvent, sendOrderUpdate } from "./order-update-plug";
import { NOTIFICATIONS_COPY } from "./notifications-copy";
import { esc } from "./templates/layout";
import { DELIVERY_CHANNEL, DELIVERY_STATE, MARKETING_SKIP, isMarketingKind, type DeliveryChannel, type MarketingSkip } from "./notification.types";
// Types only: plugs.ts imports this file's plugs, so a value import back would be a load-order cycle.
import type { ChannelPlug, DeliveryEvent, MarketingEvent, PlugOutcome } from "./plugs";

/** ux.md copy deck: "You agreed to offers from <shop>. Unsubscribe", before the document closes if it has one. */
export function withUnsubscribeFooter(html: string, shop: string, pageUrl: string): string {
  const copy = NOTIFICATIONS_COPY.unsubscribe;
  const footer = `<p class="footer">${esc(copy.footer(shop))} <a href="${esc(pageUrl)}">${esc(copy.footerLink)}</a></p>`;
  const close = html.lastIndexOf("</body>");
  return close === -1 ? `${html}${footer}` : `${html.slice(0, close)}${footer}${html.slice(close)}`;
}

export const isMarketingEvent = (e: DeliveryEvent): e is MarketingEvent => isMarketingKind(e.kind);

const skip = (reason: MarketingSkip, fallBackTo?: DeliveryChannel): PlugOutcome => ({ state: DELIVERY_STATE.SKIPPED, reason, fallBackTo });

/** Campaigns' skip reasons in the hub's words; one WhatsApp cannot take falls to email (D1, Q3). */
const WHATSAPP_SKIP: Record<SkipReason, PlugOutcome> = {
  [SKIP_REASON.NOT_OPTED_IN]: skip(MARKETING_SKIP.NOT_OPTED_IN, DELIVERY_CHANNEL.EMAIL),
  [SKIP_REASON.STOPPED]: skip(MARKETING_SKIP.STOPPED, DELIVERY_CHANNEL.EMAIL),
  [SKIP_REASON.NO_CHANNEL]: skip(MARKETING_SKIP.NO_CHANNEL, DELIVERY_CHANNEL.EMAIL),
  [SKIP_REASON.FELL_TO_EMAIL]: skip(MARKETING_SKIP.SPEND_LIMIT, DELIVERY_CHANNEL.EMAIL),
  // Over the rule on WhatsApp is over it on email too: one budget across both (D2).
  [SKIP_REASON.HOW_OFTEN]: skip(MARKETING_SKIP.OVER_LIMIT),
  // No approved template to say it in: email can still carry it.
  [SKIP_REASON.NO_TEMPLATE]: skip(MARKETING_SKIP.NO_CHANNEL, DELIVERY_CHANNEL.EMAIL),
  // Only a first offer is skipped so (audience Q33), and the hub sends none; kept so the table stays total.
  [SKIP_REASON.ALREADY_OFFERED]: skip(MARKETING_SKIP.NOT_OPTED_IN, DELIVERY_CHANNEL.EMAIL),
  // Only a send naming products is skipped so (whatsapp-sending Q32), and the hub names none; kept so the table stays total.
  [SKIP_REASON.NO_PRODUCTS]: skip(MARKETING_SKIP.NO_CHANNEL, DELIVERY_CHANNEL.EMAIL),
};
const HELD_SKIP: Record<HeldReason, MarketingSkip> = {
  [HELD_REASON.LIMIT]: MARKETING_SKIP.SPEND_LIMIT,
  [HELD_REASON.LIMIT_NOT_SET]: MARKETING_SKIP.SPEND_LIMIT_NOT_SET,
};
const EMAIL_SKIP: Record<SkipReason, PlugOutcome> = {
  [SKIP_REASON.NOT_OPTED_IN]: skip(MARKETING_SKIP.NOT_OPTED_IN),
  [SKIP_REASON.STOPPED]: skip(MARKETING_SKIP.STOPPED),
  [SKIP_REASON.NO_CHANNEL]: skip(MARKETING_SKIP.NO_CHANNEL),
  [SKIP_REASON.FELL_TO_EMAIL]: skip(MARKETING_SKIP.SPEND_LIMIT),
  [SKIP_REASON.HOW_OFTEN]: skip(MARKETING_SKIP.OVER_LIMIT),
  [SKIP_REASON.NO_TEMPLATE]: skip(MARKETING_SKIP.NO_CHANNEL),
  [SKIP_REASON.ALREADY_OFFERED]: skip(MARKETING_SKIP.NOT_OPTED_IN),
  [SKIP_REASON.NO_PRODUCTS]: skip(MARKETING_SKIP.NO_CHANNEL),
};

const renderMarketing = (event: MarketingEvent, contactId: string) =>
  marketingMessages.of(event.kind)?.({ orgId: event.orgId, contactId, facts: event.facts }) ?? Promise.resolve(null);

/** A message by WhatsApp through campaigns' one door: an order update (order-updates D3) or a marketing message; a WhatsApp accepted and never delivered was counted, so no email follows (D1). */
export const whatsAppPlug: ChannelPlug = {
  key: DELIVERY_CHANNEL.WHATSAPP,
  async deliver(delivery) {
    const { event } = delivery;
    if (isOrderUpdateEvent(event)) return sendOrderUpdate(delivery);
    if (!isMarketingEvent(event)) return { state: DELIVERY_STATE.SKIPPED, reason: "no WhatsApp for this kind" };
    const message = await renderMarketing(event, delivery.recipientId);
    if (!message) return skip(MARKETING_SKIP.NO_MESSAGE);
    if ("skip" in message) return skip(message.skip);
    // Loaded on send: campaigns reaches channels, which emits through this hub.
    const { whatsAppSendService } = await import("@server/campaigns/whatsapp-send.service");
    const ask = () =>
      whatsAppSendService.deliverByWhatsApp({
        orgId: event.orgId,
        contactId: delivery.recipientId,
        template: message.whatsApp.template,
        values: message.whatsApp.values,
        purpose: SEND_PURPOSE.MARKETING,
        sourceRef: `delivery:${delivery.id}`,
        idempotencyKey: `delivery-${delivery.id}`,
      });
    let answer: DeliverAnswer;
    try {
      answer = await ask();
      if (answer.outcome === SEND_OUTCOME.HELD) {
        const reason = HELD_SKIP[answer.reason];
        // No email to carry it: the send stays held, so Send held can still release it.
        if (!(await audienceService.may(event.orgId, delivery.recipientId, CONSENT_CHANNEL.EMAIL)).yes) return skip(reason);
        // Withdrawn so Send held cannot repeat what email carries; a release that won the race moved it on.
        if (await whatsAppSendService.withdrawHeld(event.orgId, answer.sendId)) return skip(reason, DELIVERY_CHANNEL.EMAIL);
        answer = await ask();
      }
    } catch (error) {
      if (error instanceof NotFoundError) return skip(MARKETING_SKIP.NOT_SHOP_CONTACT);
      throw error;
    }
    if (answer.outcome === SEND_OUTCOME.SENT_QUEUED) return { state: DELIVERY_STATE.SENT, providerId: answer.sendId };
    if (answer.outcome === SEND_OUTCOME.HELD) return skip(HELD_SKIP[answer.reason]);
    return WHATSAPP_SKIP[answer.reason];
  },
};

/** A marketing email: worded by the kind's owner, admitted by campaigns under the shared how-often rule (D2). */
export async function sendMarketingEmail(id: string, contactId: string, event: MarketingEvent): Promise<PlugOutcome> {
  // Worded before it is admitted, so a message with nothing to say counts no touch.
  const message = await renderMarketing(event, contactId);
  if (!message) return skip(MARKETING_SKIP.NO_MESSAGE);
  if ("skip" in message) return skip(message.skip);
  const { marketingEmailService } = await import("@server/campaigns/marketing-email.service");
  let admission;
  try {
    admission = await marketingEmailService.admit(event.orgId, contactId, `delivery:${id}`);
  } catch (error) {
    if (error instanceof NotFoundError) return skip(MARKETING_SKIP.NOT_SHOP_CONTACT);
    throw error;
  }
  if (!admission.admitted) return EMAIL_SKIP[admission.reason];
  const { emailService } = await import("./email.service");
  const { unsubscribeService } = await import("./unsubscribe.service");
  const links = unsubscribeService.linksFor(event.orgId, contactId);
  const shop = (await unsubscribeService.viewOf(event.orgId)).shopName;
  const providerId = await emailService.sendDelivery({
    to: admission.to,
    subject: message.email.subject,
    html: withUnsubscribeFooter(message.email.html, shop, links.pageUrl),
    headers: links.headers,
    idempotencyKey: `delivery-${id}`,
  });
  return { state: DELIVERY_STATE.SENT, providerId };
}
