import { whatsAppStanding } from "@server/channels/whatsapp-ready.service";
import {
  MESSAGE_CATEGORY,
  NUMBER_RATING,
  SEND_PURPOSE,
  SPEND_STATE,
  TEMPLATE_STATUS,
  type MessagingPageDTO,
  type MonthSpendDTO,
  type NumberRating,
  type SpendState,
} from "./campaigns.types";
import { atSpendingLimit, DEFAULT_ADVANCED } from "./messaging-rules";
import { messagingSettingsService } from "./messaging-settings.service";
import { estimatePaise, WHATSAPP_RATES } from "./rates";
import { whatsAppSendRepository } from "./whatsapp-send.repository";
import { whatsAppSendService } from "./whatsapp-send.service";
import { whatsAppTemplateRepository } from "./whatsapp-template.repository";

const RATING: Record<string, NumberRating> = { GREEN: NUMBER_RATING.HIGH, YELLOW: NUMBER_RATING.MEDIUM, RED: NUMBER_RATING.LOW };

/** The spend card's state (ux.md): near is 80% of the limit, compared in integers (Invariant 3). */
export function spendStateOf(limitSet: boolean, spend: MonthSpendDTO): SpendState {
  if (!limitSet) return SPEND_STATE.FIRST_USE;
  if (spend.limitPaise === null) return SPEND_STATE.NO_LIMIT;
  if (atSpendingLimit(limitSet, spend) || spend.heldCount > 0) return SPEND_STATE.AT_LIMIT;
  const used = spend.spentPaise + spend.reservedPaise;
  return used * 5 >= spend.limitPaise * 4 ? SPEND_STATE.NEAR : SPEND_STATE.OK;
}

/** "about <n> marketing messages left": what is left of the limit at the marketing rate, rounded down. */
export function marketingLeftOf(spend: MonthSpendDTO): number | null {
  if (spend.limitPaise === null) return null;
  const left = spend.limitPaise - spend.spentPaise - spend.reservedPaise;
  return left <= 0 ? 0 : Math.floor(left / WHATSAPP_RATES.paisePerMessage[MESSAGE_CATEGORY.MARKETING]);
}

/** Shop details → Messaging (R8, ux.md "State matrix — Messaging settings"): one read for the page. */
export const messagingPageService = {
  async page(orgId: string, now: Date = new Date()): Promise<MessagingPageDTO> {
    const [settings, spend, standing, templates, held] = await Promise.all([
      messagingSettingsService.get(orgId),
      whatsAppSendService.spendThisMonth(orgId, now),
      whatsAppStanding(orgId),
      whatsAppTemplateRepository.list(orgId),
      whatsAppSendRepository.heldByPurpose(orgId),
    ]);
    return {
      settings,
      spend,
      spendState: spendStateOf(settings.limitSet, spend),
      marketingLeft: marketingLeftOf(spend),
      heldPaise: held.reduce(
        (sum, h) => sum + estimatePaise(h.purpose === SEND_PURPOSE.UTILITY ? MESSAGE_CATEGORY.UTILITY : MESSAGE_CATEGORY.MARKETING, h.count),
        0,
      ),
      connected: standing.connected,
      rating: standing.quality ? (RATING[standing.quality] ?? null) : null,
      approvedTemplates: templates.filter((t) => !t.archivedAt && t.status === TEMPLATE_STATUS.APPROVED).length,
      defaults: DEFAULT_ADVANCED,
    };
  },
};
