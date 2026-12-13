import { FIRST_OFFER_TEMPLATE, SEND_OUTCOME, SEND_PURPOSE, SKIP_REASON, TEMPLATE_LANGUAGE, TEMPLATE_STATUS } from "@server/campaigns/campaigns.types";
import { messagingSettingsService } from "@server/campaigns/messaging-settings.service";
import { whatsAppSendService } from "@server/campaigns/whatsapp-send.service";
import { whatsAppTemplateService } from "@server/campaigns/whatsapp-template.service";
import { adminOrgService } from "@server/catalog/org.service";
import { productService } from "@server/catalog/product.service";
import { offersButtonService } from "@server/catalog/offers-button.service";
import { whatsAppReady } from "@server/channels/whatsapp-ready.service";
import { recordAdminActionIn } from "@server/shared/audit/audit.service";
import { uniqueViolationFields } from "@server/shared/constraint";
import { ConflictError, NotFoundError } from "@server/shared/domain-error";
import { enqueue } from "@server/shared/jobs";
import { prisma } from "@server/shared/prisma";
import { contactRepository } from "./contact.repository";
import { doneByDay, firstOfferQuickReplies, istDay, nextIstMorning } from "./first-offer";
import { firstOfferSpec } from "./first-offer.job";
import { firstOfferRunRepository, type FirstOfferRunRow } from "./first-offer-run.repository";
import {
  FIRST_OFFER_BLOCK,
  FIRST_OFFER_COPY,
  FIRST_OFFER_PER_DAY,
  FIRST_OFFER_STATE,
  type FirstOfferBlock,
  type FirstOfferDTO,
  type FirstOfferRunDTO,
  type StartFirstOfferInput,
} from "./first-offer.types";

/** A batch read and sent before the next is read: about a second at Meta's pace. */
const BATCH = 20;
const PRODUCT_CHOICES = 30;
/** The starter greets the buyer by name; with none on the contact it says "Hi there!". */
const NAME_FALLBACK = "there";


export type RunEnd = "gone" | "done" | "tomorrow";

/** The latest run's answers: runs never overlap, so everyone claimed since it started was claimed by it. */
async function runDTO(run: FirstOfferRunRow): Promise<FirstOfferRunDTO> {
  // The claims, not the pace counter: a claim commits with its send, held ones included, and a crash cannot skew it.
  const { claimed, yes, stop } = await contactRepository.firstOfferAnswers(run.orgId, run.startedAt);
  return {
    id: run.id,
    state: run.state === FIRST_OFFER_STATE.DONE ? FIRST_OFFER_STATE.DONE : FIRST_OFFER_STATE.RUNNING,
    total: run.total,
    sent: claimed,
    yes,
    stop,
    noAnswer: Math.max(claimed - yes - stop, 0),
  };
}

const firstOfferTemplateApproved = (orgId: string) => whatsAppTemplateService.approvedFor(orgId, FIRST_OFFER_TEMPLATE, [TEMPLATE_LANGUAGE.EN]);

async function shopName(orgId: string): Promise<string> {
  const [shop] = await adminOrgService.summariesFor([orgId]);
  return shop?.name ?? "";
}

async function later(orgId: string, runId: string, now: Date): Promise<RunEnd> {
  await prisma.$transaction((tx) => enqueue(tx, firstOfferSpec, { orgId, runId }, { startAfter: nextIstMorning(now) }));
  return "tomorrow";
}

/**
 * A shop's one first offer to its phone and file contacts (audience D5, R8, A6; consent-core Q11): Send starts a
 * run, the `audience.first-offer` job sends up to 100 an IST day through campaigns' port, each contact claimed
 * once ever by the port itself, and the counts are read from who answered.
 */
export const firstOfferService = {
  /** The Grow card's line and the sheet: who is left, the latest run, the cost against the month, what blocks Send. */
  async view(orgId: string, now: Date = new Date()): Promise<FirstOfferDTO> {
    const [eligible, latest, connected, settings, templates, spend, picker, shop, [first], storeButtonOn] = await Promise.all([
      contactRepository.countFirstOfferCandidates(orgId),
      firstOfferRunRepository.latest(orgId),
      whatsAppReady(orgId),
      messagingSettingsService.get(orgId),
      whatsAppTemplateService.list(orgId),
      whatsAppSendService.spendThisMonth(orgId, now),
      productService.listForPicker({ orgId, limit: PRODUCT_CHOICES }),
      shopName(orgId),
      contactRepository.firstOfferCandidates(orgId, null, 1),
      offersButtonService.isOn(orgId),
    ]);
    const template = templates.find(
      (t) => t.name === FIRST_OFFER_TEMPLATE && t.language === TEMPLATE_LANGUAGE.EN && t.status === TEMPLATE_STATUS.APPROVED && !t.archived,
    );
    const products = picker.products.map((p) => ({ id: p.id, name: p.name }));
    let blocked: FirstOfferBlock | null = null;
    if (!connected) blocked = FIRST_OFFER_BLOCK.NOT_CONNECTED;
    else if (!settings.limitSet) blocked = FIRST_OFFER_BLOCK.LIMIT_NOT_SET;
    else if (!template) blocked = FIRST_OFFER_BLOCK.NO_TEMPLATE;
    else if (products.length === 0) blocked = FIRST_OFFER_BLOCK.NO_PRODUCT;
    const pricePaise = template?.pricePaise ?? 0;
    const fill = (text: string) =>
      text.replace(/\{\{\s*CUSTOMER_NAME\s*\}\}/g, first?.name?.trim() || NAME_FALLBACK).replace(/\{\{\s*SHOP_NAME\s*\}\}/g, shop);
    return {
      eligible,
      run: latest ? await runDTO(latest) : null,
      connected,
      storeButtonOn,
      blocked,
      pricePaise,
      estimatePaise: pricePaise * eligible,
      usedPaise: spend.spentPaise + spend.reservedPaise,
      limitPaise: spend.limitPaise,
      doneBy: doneByDay(now, eligible, FIRST_OFFER_PER_DAY),
      products,
      preview: template
        ? { body: fill(template.content.body), footer: template.content.footer, buttons: template.content.buttons.map((b) => b.text) }
        : null,
    };
  },

  /**
   * Send (ux.md journey 7): refused while WhatsApp, the limit or the template is missing, when no one is left,
   * when more qualify than the button showed, and while a run is going. The run and its job commit together.
   */
  async start(orgId: string, actorId: string, input: StartFirstOfferInput, now: Date = new Date()): Promise<FirstOfferRunDTO> {
    if (!(await whatsAppReady(orgId))) throw new ConflictError(FIRST_OFFER_COPY.notConnected);
    if (!(await messagingSettingsService.get(orgId)).limitSet) throw new ConflictError(FIRST_OFFER_COPY.limitNotSet);
    if (!(await firstOfferTemplateApproved(orgId))) throw new ConflictError(FIRST_OFFER_COPY.noTemplate);
    const product = await productService.listingFacts(input.productId, orgId);
    if (!product) throw new NotFoundError(FIRST_OFFER_COPY.noProduct, { field: "productId" });
    const eligible = await contactRepository.countFirstOfferCandidates(orgId);
    if (eligible === 0) throw new ConflictError(FIRST_OFFER_COPY.nothingToSend);
    if (eligible > input.count) throw new ConflictError(FIRST_OFFER_COPY.moreArrived);
    try {
      const run = await prisma.$transaction(async (tx) => {
        const created = await firstOfferRunRepository.create(tx, {
          orgId,
          productId: product.id,
          productName: product.name,
          total: eligible,
          day: istDay(now),
          startedById: actorId,
        });
        await enqueue(tx, firstOfferSpec, { orgId, runId: created.id });
        await recordAdminActionIn(tx, { adminId: actorId, action: "FIRST_OFFER_STARTED", resource: "FirstOfferRun", resourceId: created.id, metadata: { orgId, total: eligible, productId: product.id } });
        return created;
      });
      return await runDTO(run);
    } catch (error) {
      // The one-running index is partial, so the violation names no column; this create has no other unique.
      if (uniqueViolationFields(error) !== null) throw new ConflictError(FIRST_OFFER_COPY.alreadyRunning);
      throw error;
    }
  },

  /**
   * One day of a run (D5): each contact's place in the day is taken before the port is asked and given back
   * when it did not queue. A hold at the spending limit and a how-often skip wait for the next morning; a lost
   * connection or template ends the run; it is done when no one is left or its total has gone.
   */
  async run(orgId: string, runId: string, now: Date = new Date()): Promise<RunEnd> {
    const run = await firstOfferRunRepository.find(orgId, runId);
    if (!run || run.state !== FIRST_OFFER_STATE.RUNNING) return "gone";
    // Ended rather than waited on: a run waiting forever would block the next Send, which shows the fix (Q34).
    if (!(await whatsAppReady(orgId)) || !(await firstOfferTemplateApproved(orgId))) {
      await firstOfferRunRepository.finish(runId, now);
      return "done";
    }
    const shop = await shopName(orgId);
    const day = istDay(now);
    let cursor: string | null = null;
    let deferred = false;
    for (;;) {
      const batch = await contactRepository.firstOfferCandidates(orgId, cursor, BATCH);
      if (batch.length === 0) {
        if (deferred) return later(orgId, runId, now);
        await firstOfferRunRepository.finish(runId, now);
        return "done";
      }
      for (const contact of batch) {
        cursor = contact.id;
        if (!(await firstOfferRunRepository.reserveSlot(runId, day, FIRST_OFFER_PER_DAY))) {
          const current = await firstOfferRunRepository.find(orgId, runId);
          if (!current || current.state !== FIRST_OFFER_STATE.RUNNING) return "gone";
          if (current.sent >= current.total) {
            await firstOfferRunRepository.finish(runId, now);
            return "done";
          }
          return later(orgId, runId, now);
        }
        let answer;
        try {
          answer = await whatsAppSendService.deliverByWhatsApp(
            {
              orgId,
              contactId: contact.id,
              template: { name: FIRST_OFFER_TEMPLATE, language: TEMPLATE_LANGUAGE.EN },
              values: { customer_name: contact.name?.trim() || NAME_FALLBACK, shop_name: shop, product: run.productName },
              purpose: SEND_PURPOSE.FIRST_OFFER,
              sourceRef: `first-offer:${runId}`,
              // The day is in the key so a contact skipped on how-often is asked again tomorrow.
              idempotencyKey: `first-offer:${runId}:${contact.id}:${day}`,
              quickReplies: firstOfferQuickReplies(contact.id),
            },
            now,
          );
        } catch (error) {
          await firstOfferRunRepository.releaseSlot(runId, day);
          if (error instanceof NotFoundError) continue;
          throw error;
        }
        if (answer.outcome === SEND_OUTCOME.SENT_QUEUED) continue;
        await firstOfferRunRepository.releaseSlot(runId, day);
        if (answer.outcome === SEND_OUTCOME.HELD) return later(orgId, runId, now);
        if (answer.reason === SKIP_REASON.NO_TEMPLATE) return later(orgId, runId, now);
        if (answer.reason === SKIP_REASON.HOW_OFTEN) deferred = true;
      }
    }
  },
};
