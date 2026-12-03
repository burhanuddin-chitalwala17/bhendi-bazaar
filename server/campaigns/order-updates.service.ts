import { whatsAppReady } from "@server/channels/whatsapp-ready.service";
import { ConflictError } from "@server/shared/domain-error";
import {
  CAMPAIGNS_COPY,
  MESSAGE_CATEGORY,
  ORDER_UPDATE_TEMPLATE,
  ORDER_UPDATES_STATE,
  TEMPLATE_STATUS,
  type OrderUpdatesCardDTO,
  type OrderUpdatesState,
} from "./campaigns.types";
import { messagingSettingsService } from "./messaging-settings.service";
import { WHATSAPP_RATES } from "./rates";
import { whatsAppSendService } from "./whatsapp-send.service";
import { whatsAppTemplateRepository } from "./whatsapp-template.repository";

/** The Order updates card on the shop's Notifications page (order-updates R1, Q5, ux.md state matrix). */
export const orderUpdatesService = {
  async card(orgId: string, now: Date = new Date()): Promise<OrderUpdatesCardDTO> {
    const [connected, settings, month, spend, templates] = await Promise.all([
      whatsAppReady(orgId),
      messagingSettingsService.get(orgId),
      whatsAppSendService.orderUpdatesThisMonth(orgId, now),
      whatsAppSendService.spendThisMonth(orgId, now),
      whatsAppTemplateRepository.list(orgId),
    ]);
    const approved = templates.some((t) => t.name === ORDER_UPDATE_TEMPLATE && !t.archivedAt && t.status === TEMPLATE_STATUS.APPROVED);
    // An unanswered limit step holds every send too (whatsapp-sending R2), so updates go by email just the same.
    const atLimit = !settings.limitSet || (spend.limitPaise !== null && spend.spentPaise + spend.reservedPaise >= spend.limitPaise);
    const state: OrderUpdatesState = !connected
      ? ORDER_UPDATES_STATE.NOT_CONNECTED
      : !settings.orderUpdatesOnWhatsApp
        ? ORDER_UPDATES_STATE.OFF
        : !approved
          ? ORDER_UPDATES_STATE.IN_REVIEW
          : atLimit
            ? ORDER_UPDATES_STATE.AT_LIMIT
            : ORDER_UPDATES_STATE.ON;
    return { state, pricePaise: WHATSAPP_RATES.paisePerMessage[MESSAGE_CATEGORY.UTILITY], ...month };
  },

  /** Only a connected shop turns it on: the card offers no switch before (R1). Turning off is always allowed. */
  async set(orgId: string, actorId: string, on: boolean): Promise<OrderUpdatesCardDTO> {
    if (on && !(await whatsAppReady(orgId))) throw new ConflictError(CAMPAIGNS_COPY.orderUpdatesNotConnected);
    await messagingSettingsService.setOrderUpdates(orgId, actorId, on);
    return this.card(orgId);
  },
};
