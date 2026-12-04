import { whatsAppPort } from "@server/channels/whatsapp-port.service";
import { whatsAppReady } from "@server/channels/whatsapp-ready.service";
import { contactListService } from "@server/audience/contact-list.service";
import { DomainError } from "@server/shared/domain-error";
import { CAMPAIGN_COPY, type CampaignReviewDTO } from "./campaign.types";
import { MESSAGE_CATEGORY, TEMPLATE_BLANK, TEMPLATE_STATUS, type MessageCategory } from "./campaigns.types";
import type { CampaignRow } from "./campaign.repository";
import { marketingTouchRepository } from "./marketing-touch.repository";
import { istWindowStarts } from "./messaging-rules";
import { messagingSettingsService } from "./messaging-settings.service";
import { estimatePaise } from "./rates";
import { blanksOf, hasProducts } from "./templates";
import { whatsAppSendService } from "./whatsapp-send.service";
import { whatsAppTemplateRepository } from "./whatsapp-template.repository";

/** Blanks the send fills for each person and for the shop; every other one is the shop's to fill (Q1). */
const FILLED_AT_SEND: ReadonlySet<string> = new Set([TEMPLATE_BLANK.CUSTOMER_NAME, TEMPLATE_BLANK.SHOP_NAME]);

/** The draft's refusals that stop a review (ux.md: Refused), each on its field. */
async function templateOf(campaign: CampaignRow): Promise<MessageCategory> {
  if (!campaign.templateId) throw new DomainError(CAMPAIGN_COPY.pickTemplate, { field: "templateId" });
  const template = await whatsAppTemplateRepository.find(campaign.orgId, campaign.templateId);
  if (!template || template.archivedAt || template.status !== TEMPLATE_STATUS.APPROVED) {
    throw new DomainError(CAMPAIGN_COPY.templateNotApproved, { field: "templateId" });
  }
  const values = campaign.values as Record<string, unknown>;
  const body = (template.content as { body?: unknown }).body;
  for (const blank of blanksOf(typeof body === "string" ? body : "")) {
    if (FILLED_AT_SEND.has(blank)) continue;
    const value = values[blank.toLowerCase()];
    if (typeof value !== "string" || !value.trim()) throw new DomainError(CAMPAIGN_COPY.blankUnfilled, { field: `values.${blank.toLowerCase()}` });
  }
  await assertProducts(campaign, hasProducts(template.content as { buttons?: unknown }));
  return template.category === MESSAGE_CATEGORY.UTILITY ? MESSAGE_CATEGORY.UTILITY : MESSAGE_CATEGORY.MARKETING;
}

/**
 * Products go only in a template whose button opens them, and only those in the shop's WhatsApp catalogue now
 * (whatsapp-campaigns Q23, D6): one that is not is refused here, not dropped unseen.
 */
async function assertProducts(campaign: CampaignRow, button: boolean): Promise<void> {
  const field = { field: "productIds" };
  if (!button) {
    if (campaign.productIds.length > 0) throw new DomainError(CAMPAIGN_COPY.noProductsButton, field);
    return;
  }
  if (campaign.productIds.length === 0) throw new DomainError(CAMPAIGN_COPY.productsNeeded, field);
  const there = await whatsAppPort.onWhatsApp(campaign.orgId, campaign.productIds);
  if (there.length < campaign.productIds.length) throw new DomainError(CAMPAIGN_COPY.productsNotOnWhatsApp, field);
}

/**
 * The review (whatsapp-campaigns D2, R2, Q3): the list read now, the how-often rule previewed without a lock or a
 * reservation, the estimate at the template's category and the month's spend. Writes nothing.
 */
export const campaignReviewService = {
  async evaluate(campaign: CampaignRow, now: Date = new Date()): Promise<{ review: CampaignReviewDTO; contactIds: string[] }> {
    const category = await templateOf(campaign);
    if (!campaign.listId) throw new DomainError(CAMPAIGN_COPY.pickList, { field: "listId" });
    const { orgId } = campaign;
    const [reach, settings, spend, connected] = await Promise.all([
      contactListService.listReach(orgId, campaign.listId, now),
      messagingSettingsService.get(orgId),
      whatsAppSendService.spendThisMonth(orgId, now),
      whatsAppReady(orgId),
    ]);
    const howOften = await marketingTouchRepository.atRule(orgId, reach.mayReceive, istWindowStarts(now), { day: settings.howOftenDay, week: settings.howOftenWeek });
    const willGet = reach.mayReceive.length - howOften;
    const pricePaise = estimatePaise(category);
    const total = estimatePaise(category, willGet);
    const room = spend.limitPaise === null ? null : Math.max(spend.limitPaise - spend.spentPaise - spend.reservedPaise, 0);
    const overLimitPaise = room === null ? 0 : Math.max(total - room, 0);
    const wouldHold = overLimitPaise === 0 || room === null ? 0 : willGet - Math.floor(room / pricePaise);
    return {
      contactIds: reach.mayReceive,
      review: {
        listSize: reach.mayReceive.length + reach.notOptedIn + reach.stopped,
        willGet,
        skipped: { notOptedIn: reach.notOptedIn, stopped: reach.stopped, howOften },
        category,
        pricePaise,
        estimatePaise: total,
        month: { spentPaise: spend.spentPaise, reservedPaise: spend.reservedPaise, limitPaise: spend.limitPaise, limitSet: settings.limitSet },
        overLimitPaise,
        wouldHold,
        connected,
      },
    };
  },
};
