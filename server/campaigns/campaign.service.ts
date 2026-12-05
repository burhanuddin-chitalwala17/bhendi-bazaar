import { productService } from "@server/catalog/product.service";
import { whatsAppPort } from "@server/channels/whatsapp-port.service";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { enqueue } from "@server/shared/jobs";
import { prisma } from "@server/shared/prisma";
import { campaignReportService } from "./campaign-report.service";
import { campaignReviewService } from "./campaign-review.service";
import { campaignRepository, type CampaignRow } from "./campaign.repository";
import { campaignRunSpec } from "./campaign-run.job";
import {
  CAMPAIGN_COPY,
  CAMPAIGN_STATE,
  EDITABLE_STATES,
  MAX_CAMPAIGN_PRODUCTS,
  MAX_RECIPIENTS,
  NOT_SENT_REASON,
  type CampaignConfirmInput,
  type CampaignDraftInput,
  type CampaignReportDTO,
  type CampaignDTO,
  type CampaignProductDTO,
  type CampaignProductPageDTO,
  CAMPAIGN_PRODUCT_PAGE,
  MAX_PRODUCT_SEARCH_PAGE,
  type CampaignReviewDTO,
  type CampaignState,
} from "./campaign.types";
import { whatsAppTemplateRepository } from "./whatsapp-template.repository";

function dto(row: CampaignRow): CampaignDTO {
  return {
    id: row.id,
    name: row.name,
    templateId: row.templateId,
    values: row.values as Record<string, string>,
    productIds: row.productIds,
    listId: row.listId,
    state: row.state as CampaignState,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    confirmedCount: row.confirmedCount,
    estimatePaise: row.estimatePaise,
    version: row.version,
    createdById: row.createdById,
    scheduledById: row.scheduledById,
    startedById: row.startedById,
    stoppedById: row.stoppedById,
    createdAt: row.createdAt.toISOString(),
  };
}

/** A draft names only the shop's own template and products (R1); a half-made one still saves (ux.md: Partial). */
async function assertDraft(orgId: string, input: CampaignDraftInput): Promise<CampaignDraftInput> {
  const productIds = [...new Set(input.productIds)];
  if (productIds.length > MAX_CAMPAIGN_PRODUCTS) throw new DomainError(CAMPAIGN_COPY.tooManyProducts, { field: "productIds" });
  if (productIds.length > 0 && (await productService.orgsOf(productIds)).some((o) => o !== orgId)) {
    throw new DomainError(CAMPAIGN_COPY.productNotFound, { field: "productIds" });
  }
  if (input.templateId && !(await whatsAppTemplateRepository.find(orgId, input.templateId))) {
    throw new DomainError(CAMPAIGN_COPY.templateNotApproved, { field: "templateId" });
  }
  return { ...input, productIds };
}

async function found(orgId: string, id: string): Promise<CampaignRow> {
  const row = await campaignRepository.find(orgId, id);
  if (!row) throw new NotFoundError(CAMPAIGN_COPY.notFound);
  return row;
}

/** How many catalogue products the editor offers, newest first, before a search (Q23, Q24). */
const PRODUCT_CHOICES = 100;

/** A shop's campaigns (social-selling/whatsapp-campaigns R1–R3, R7, D1–D3). Every member sees every one (R7). */

export const campaignService = {
  /**
   * The products a campaign can show: the newest in the shop's WhatsApp catalogue, named, and any the draft already
   * picked, those no longer there marked so the shop can take them off (whatsapp-campaigns Q23).
   */
  async productChoices(orgId: string, picked: readonly string[] = []): Promise<CampaignProductDTO[]> {
    const [newest, pickedThere] = await Promise.all([whatsAppPort.onWhatsApp(orgId, null, PRODUCT_CHOICES), whatsAppPort.onWhatsApp(orgId, picked)]);
    const there = new Set([...newest, ...pickedThere].map((i) => i.productId));
    const ids = [...new Set([...picked, ...newest.map((i) => i.productId)])];
    const products = await productService.forMessage(orgId, ids);
    return products
      .filter((p) => there.has(p.id) ? !p.archived : picked.includes(p.id))
      .map((p) => ({ id: p.id, name: p.name, onWhatsApp: there.has(p.id) && !p.archived }));
  },

  /** One page of the shop's products live in its WhatsApp catalogue whose name or SKU holds `term` (whatsapp-campaigns Q24). */
  async searchProducts(orgId: string, term: string, page: number): Promise<CampaignProductPageDTO> {
    const ids = await whatsAppPort.productIdsOnWhatsApp(orgId);
    const skip = (page - 1) * CAMPAIGN_PRODUCT_PAGE;
    const found = await productService.searchAmong(orgId, ids, term, { skip, take: CAMPAIGN_PRODUCT_PAGE });
    return {
      products: found.products.map((p) => ({ id: p.id, name: p.name, onWhatsApp: true })),
      total: found.total,
      nextPage: skip + found.products.length < found.total && page < MAX_PRODUCT_SEARCH_PAGE ? page + 1 : null,
    };
  },

  async list(orgId: string): Promise<CampaignDTO[]> {
    return (await campaignRepository.list(orgId)).map(dto);
  },

  async get(orgId: string, id: string): Promise<CampaignDTO> {
    return dto(await found(orgId, id));
  },

  async create(orgId: string, actorId: string, input: CampaignDraftInput): Promise<CampaignDTO> {
    return dto(await campaignRepository.create(orgId, actorId, await assertDraft(orgId, input)));
  },

  /** Until it starts (Q13); a scheduled one goes back to a draft, to be reviewed and confirmed again. */
  async edit(orgId: string, id: string, version: number, input: CampaignDraftInput): Promise<CampaignDTO> {
    const current = await found(orgId, id);
    if (!EDITABLE_STATES.includes(current.state as CampaignState)) throw new ConflictError(CAMPAIGN_COPY.notEditable);
    const row = await campaignRepository.edit(orgId, id, version, await assertDraft(orgId, input));
    if (!row) throw new ConflictError(CAMPAIGN_COPY.changed);
    return dto(row);
  },

  /** The report (R6, D5): read from the recipients and their sends, so it is right at every point of the run. */
  async report(orgId: string, id: string): Promise<CampaignReportDTO> {
    return campaignReportService.of(await found(orgId, id));
  },

  /** The review sheet (R2): nothing is written. */
  async review(orgId: string, id: string, now: Date = new Date()): Promise<CampaignReviewDTO> {
    return (await campaignReviewService.evaluate(await found(orgId, id), now)).review;
  },

  /**
   * Send now or at the draft's minute (R3, D3): the review is run again, and refused if more qualify than the shop
   * saw on the button (Q3). The snapshot, the state and the run's job commit together.
   */
  async confirm(orgId: string, id: string, actorId: string, input: CampaignConfirmInput & { at: "now" | "scheduled" }, now: Date = new Date()): Promise<CampaignDTO> {
    const campaign = await found(orgId, id);
    if (campaign.state !== CAMPAIGN_STATE.DRAFT || campaign.version !== input.version) throw new ConflictError(CAMPAIGN_COPY.changed);
    const scheduled = input.at === "scheduled";
    if (scheduled && !campaign.scheduledAt) throw new DomainError(CAMPAIGN_COPY.noTime, { field: "scheduledAt" });
    if (scheduled && campaign.scheduledAt && campaign.scheduledAt <= now) throw new DomainError(CAMPAIGN_COPY.pastTime, { field: "scheduledAt" });

    const { review, contactIds } = await campaignReviewService.evaluate(campaign, now);
    if (!review.connected) throw new ConflictError(CAMPAIGN_COPY.notConnected);
    if (!review.month.limitSet) throw new ConflictError(CAMPAIGN_COPY.limitNotSet);
    if (review.willGet <= 0) throw new DomainError(CAMPAIGN_COPY.noOne);
    if (contactIds.length > MAX_RECIPIENTS) throw new DomainError(CAMPAIGN_COPY.tooMany);
    if (review.willGet > input.count) throw new ConflictError(CAMPAIGN_COPY.countChanged);

    const state = scheduled ? CAMPAIGN_STATE.SCHEDULED : CAMPAIGN_STATE.SENDING;
    const scheduledAt = scheduled ? campaign.scheduledAt : null;
    await prisma.$transaction(async (tx) => {
      const moved = await campaignRepository.confirm(tx, orgId, id, input.version, {
        state,
        scheduledAt,
        confirmedCount: review.willGet,
        estimatePaise: review.estimatePaise,
        actorId,
        contactIds,
      });
      if (!moved) throw new ConflictError(CAMPAIGN_COPY.changed);
      await enqueue(tx, campaignRunSpec, { orgId, campaignId: id, version: input.version + 1 }, scheduledAt ? { startAfter: scheduledAt } : {});
    });
    return dto(await found(orgId, id));
  },

  /** Stop while sending (R5, A3): those not yet sent are marked NOT_SENT and never charged. */
  async stop(orgId: string, id: string, actorId: string): Promise<CampaignDTO> {
    await found(orgId, id);
    if (!(await campaignRepository.end(orgId, id, [CAMPAIGN_STATE.SENDING], CAMPAIGN_STATE.STOPPED, NOT_SENT_REASON.STOPPED, actorId))) {
      throw new ConflictError(CAMPAIGN_COPY.notSending);
    }
    return dto(await found(orgId, id));
  },

  /** Cancel before it starts, or when it waits late (Q13); its queued run then finds it ended. */
  async cancel(orgId: string, id: string, actorId: string): Promise<CampaignDTO> {
    await found(orgId, id);
    const from = [CAMPAIGN_STATE.DRAFT, CAMPAIGN_STATE.SCHEDULED, CAMPAIGN_STATE.LATE];
    if (!(await campaignRepository.end(orgId, id, from, CAMPAIGN_STATE.CANCELLED, NOT_SENT_REASON.CANCELLED, actorId))) {
      throw new ConflictError(CAMPAIGN_COPY.notCancellable);
    }
    return dto(await found(orgId, id));
  },

  /** Send now on a late campaign (ux.md journey 6): each send re-checks consent and how often, to no more than confirmed (Q3). */
  async sendLate(orgId: string, id: string, actorId: string): Promise<CampaignDTO> {
    const campaign = await found(orgId, id);
    await prisma.$transaction(async (tx) => {
      if (!(await campaignRepository.resumeLate(tx, orgId, id, campaign.version, actorId))) throw new ConflictError(CAMPAIGN_COPY.notLate);
      await enqueue(tx, campaignRunSpec, { orgId, campaignId: id, version: campaign.version });
    });
    return dto(await found(orgId, id));
  },
};
