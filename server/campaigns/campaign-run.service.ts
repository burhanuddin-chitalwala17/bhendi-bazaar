import { audienceService } from "@server/audience/audience.service";
import { adminOrgService } from "@server/catalog/org.service";
import { NotFoundError } from "@server/shared/domain-error";
import { campaignRepository, type CampaignRow } from "./campaign.repository";
import type { CampaignRunPayload } from "./campaign-run.job";
import {
  CAMPAIGN_COPY,
  CAMPAIGN_STATE,
  LATE_AFTER_MS,
  NOT_SENT_REASON,
  RECIPIENT_FAIL_REASON,
  RECIPIENT_STATE,
} from "./campaign.types";
import {
  SEND_OUTCOME,
  SEND_PURPOSE,
  SKIP_REASON,
  TEMPLATE_BLANK,
  type DeliverAnswer,
  type TemplateLanguage,
} from "./campaigns.types";
import { blanksOf, hasProducts } from "./templates";
import { whatsAppSendService } from "./whatsapp-send.service";
import { whatsAppTemplateRepository } from "./whatsapp-template.repository";

/** About a second at Meta's pace: what still goes after a stop, and how often the count is read. */
const BATCH = 20;

export type RunEnd = "gone" | "late" | "not-sending" | "stopped" | "done";

type Message = {
  name: string;
  language: TemplateLanguage;
  shared: Record<string, string>;
  wantsName: boolean;
  /** The campaign's products, for a template whose button opens them (Q23); the port leaves out any gone since. */
  productIds: string[];
};

/** The template and the values every recipient shares; only the customer's name differs per person. */
async function messageOf(campaign: CampaignRow): Promise<Message | null> {
  const template = campaign.templateId
    ? await whatsAppTemplateRepository.find(campaign.orgId, campaign.templateId)
    : null;
  if (!template) return null;
  const body = (template.content as { body?: unknown }).body;
  const blanks = blanksOf(typeof body === "string" ? body : "");
  const [shop] = await adminOrgService.summariesFor([campaign.orgId]);
  const own = campaign.values as Record<string, string>;
  const shared: Record<string, string> = {};
  for (const blank of blanks) {
    if (blank === TEMPLATE_BLANK.CUSTOMER_NAME) continue;
    shared[blank.toLowerCase()] =
      blank === TEMPLATE_BLANK.SHOP_NAME
        ? (shop?.name ?? "")
        : (own[blank.toLowerCase()] ?? "");
  }
  return {
    name: template.name,
    language: template.language as TemplateLanguage,
    shared,
    wantsName: blanks.includes(TEMPLATE_BLANK.CUSTOMER_NAME),
    productIds: hasProducts(template.content as { buttons?: unknown }) ? campaign.productIds : [],
  };
}

function recipientOf(answer: DeliverAnswer) {
  if (answer.outcome === SEND_OUTCOME.SENT_QUEUED)
    return { state: RECIPIENT_STATE.SENT, reason: null, sendId: answer.sendId };
  // A hold keeps its send row, released only by Send held; it keeps its place under the confirmed count too.
  return {
    state: RECIPIENT_STATE.SKIPPED,
    reason: answer.reason,
    sendId: answer.sendId,
  };
}

const keyOf = (campaignId: string, contactId: string) =>
  `campaign:${campaignId}:${contactId}`;

/** Sends to each claimed person through the one door; the key makes a repeated ask answer the first. */
async function deliver(
  campaign: CampaignRow,
  message: Message | null,
  contactIds: string[],
): Promise<void> {
  const { orgId, id } = campaign;
  const names = message?.wantsName
    ? await audienceService.namesOf(orgId, contactIds)
    : new Map<string, string | null>();
  for (const contactId of contactIds) {
    if (!message) {
      await campaignRepository.answer(id, contactId, {
        state: RECIPIENT_STATE.SKIPPED,
        reason: SKIP_REASON.NO_TEMPLATE,
        sendId: null,
      });
      continue;
    }
    const values = message.wantsName
      ? {
          ...message.shared,
          customer_name:
            names.get(contactId)?.trim() || CAMPAIGN_COPY.customerNameFallback,
        }
      : message.shared;
    try {
      const answer = await whatsAppSendService.deliverByWhatsApp({
        orgId,
        contactId,
        template: { name: message.name, language: message.language },
        values,
        purpose: SEND_PURPOSE.MARKETING,
        sourceRef: `campaign:${id}`,
        idempotencyKey: keyOf(id, contactId),
        ...(message.productIds.length > 0 ? { productIds: message.productIds } : {}),
      });
      await campaignRepository.answer(id, contactId, recipientOf(answer));
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
      await campaignRepository.answer(id, contactId, {
        state: RECIPIENT_STATE.FAILED,
        reason: RECIPIENT_FAIL_REASON.NOT_A_CONTACT,
        sendId: null,
      });
    }
  }
}

/** After a stop: a claim a crash left unanswered is what its send became, or NOT_SENT if it never left. */
async function settleUnanswered(campaign: CampaignRow): Promise<void> {
  for (;;) {
    const contactIds = await campaignRepository.unanswered(campaign.id, BATCH);
    if (contactIds.length === 0) return;
    for (const contactId of contactIds) {
      const earlier = await whatsAppSendService.earlier(
        campaign.orgId,
        keyOf(campaign.id, contactId),
      );
      await campaignRepository.answer(
        campaign.id,
        contactId,
        earlier
          ? recipientOf(earlier)
          : {
              state: RECIPIENT_STATE.NOT_SENT,
              reason: NOT_SENT_REASON.STOPPED,
              sendId: null,
            },
      );
    }
  }
}

/**
 * A confirmed campaign's run (whatsapp-campaigns D4, R3, R5, Q3, Q13). People are claimed from PENDING in small
 * batches under the campaign's row lock before the port is asked, so the confirmed count holds exactly and a stop
 * lets at most one batch go; the rows are the checkpoints, and a crash's claims are answered first on the retry.
 */
export const campaignRunService = {
  async run(
    payload: CampaignRunPayload,
    now: Date = new Date(),
  ): Promise<RunEnd> {
    const { orgId, campaignId, version } = payload;
    const campaign = await campaignRepository.find(orgId, campaignId);
    if (!campaign || campaign.version !== version) return "gone";
    if (campaign.state === CAMPAIGN_STATE.SCHEDULED) {
      if (
        await campaignRepository.markLate(
          orgId,
          campaignId,
          version,
          new Date(now.getTime() - LATE_AFTER_MS),
        )
      )
        return "late";
      if (!(await campaignRepository.start(orgId, campaignId, version)))
        return "not-sending";
    } else if (campaign.state !== CAMPAIGN_STATE.SENDING) {
      await settleUnanswered(campaign);
      return "not-sending";
    }

    const message = await messageOf(campaign);
    for (
      let left = await campaignRepository.unanswered(campaignId, BATCH);
      left.length > 0;
      left = await campaignRepository.unanswered(campaignId, BATCH)
    ) {
      await deliver(campaign, message, left);
    }
    for (;;) {
      const claimed = await campaignRepository.claimBatch(campaignId, BATCH);
      if (claimed.length === 0) break;
      await deliver(campaign, message, claimed);
    }
    return (await campaignRepository.finish(orgId, campaignId))
      ? "done"
      : "stopped";
  },
};
