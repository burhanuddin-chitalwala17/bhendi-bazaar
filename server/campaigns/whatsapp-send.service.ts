import type { Prisma } from "@prisma/client";

import { audienceService } from "@server/audience/audience.service";
import { whatsAppPort } from "@server/channels/whatsapp-port.service";
import { CONSENT_CHANNEL, MAY_REASON } from "@server/audience/consent.types";
import { recordAdminAction } from "@server/shared/audit/audit.service";
import { isUniqueViolation } from "@server/shared/constraint";
import { NotFoundError } from "@server/shared/domain-error";
import { enqueue } from "@server/shared/jobs";
import { prisma } from "@server/shared/prisma";
import {
  CAMPAIGNS_COPY,
  HELD_REASON,
  isHeldReason,
  MAX_MESSAGE_PRODUCTS,
  isSkipReason,
  SEND_OUTCOME,
  SEND_PURPOSE,
  SKIP_REASON,
  TOUCH_CHANNEL,
  WA_SEND_STATE,
  type DeliverAnswer,
  type DeliverByWhatsAppInput,
  type HeldReason,
  type MonthSpendDTO,
  type SendHeldResult,
  type SendPurpose,
  type SkipReason,
  type TouchCounts,
  ORDER_UPDATE_SOURCE,
  type OrderUpdateMonthDTO,
} from "./campaigns.types";
import { marketingTouchRepository } from "./marketing-touch.repository";
import { atSpendingLimit, istMonth, istWindowStarts, SKIP_FOR_MAY, withinHowOften } from "./messaging-rules";
import { messagingSettingsService } from "./messaging-settings.service";
import { messagingSpendRepository } from "./messaging-spend.repository";
import { estimatePaise } from "./rates";
import { limitNoticeSpec } from "./limit-notice.job";
import { waSendSpec } from "./wa-send.job";
import { whatsAppTemplateService } from "./whatsapp-template.service";
import { whatsAppSendRepository, type Admitted, type WhatsAppSendRow } from "./whatsapp-send.repository";

type Admission = Admitted & { tellShop: boolean };

const skipped = (reason: SkipReason, language: string): Admission => ({ state: WA_SEND_STATE.SKIPPED, reason, estimatePaise: 0, spendMonth: null, language, tellShop: false });
const held = (reason: HeldReason, language: string, tellShop = false): Admission => ({ state: WA_SEND_STATE.HELD, reason, estimatePaise: 0, spendMonth: null, language, tellShop });

/** Why a first offer was not admitted: a STOP is said as such, anything else is an offer already had or answered. */
async function firstOfferRefusal(tx: Prisma.TransactionClient, orgId: string, contactId: string): Promise<SkipReason> {
  const may = await audienceService.may(orgId, contactId, CONSENT_CHANNEL.WHATSAPP, tx);
  return !may.yes && may.reason === MAY_REASON.STOPPED ? SKIP_REASON.STOPPED : SKIP_REASON.ALREADY_OFFERED;
}

/**
 * D1's checks, in one transaction: consent, then the shop's approved template in the buyer's language
 * (R7), then the how-often rule for marketing under the buyer's lock, then the spend reservation at the
 * template's category (Q14). Only a queued marketing send writes a touch. A first offer (audience Q33)
 * takes its once-ever claim in place of consent, after the template and how-often, so a skip there leaves
 * the contact unclaimed; a release (`released`) asks that the claim is still held instead.
 */
async function admit(
  tx: Prisma.TransactionClient,
  send: { orgId: string; contactId: string; purpose: SendPurpose; sourceRef: string; templateName: string; language: string; productsGone: boolean; released?: boolean },
  now: Date,
): Promise<Admission> {
  const firstOffer = send.purpose === SEND_PURPOSE.FIRST_OFFER;
  if (!firstOffer) {
    const may = await audienceService.may(send.orgId, send.contactId, CONSENT_CHANNEL.WHATSAPP, tx);
    if (!may.yes) return skipped(SKIP_FOR_MAY[may.reason], send.language);
  }

  // A held first offer skipped on release gives its claim back, so the contact's one offer is not spent on nothing.
  const skipBeforeClaim = async (reason: SkipReason, language: string): Promise<Admission> => {
    if (firstOffer && send.released) await audienceService.unclaimFirstOffer(send.orgId, send.contactId, tx);
    return skipped(reason, language);
  };

  const buyer = await audienceService.languageOf(send.orgId, send.contactId, tx);
  const template = await whatsAppTemplateService.approvedFor(send.orgId, send.templateName, [buyer, send.language], tx);
  if (!template) return skipBeforeClaim(SKIP_REASON.NO_TEMPLATE, send.language);
  const { language } = template;
  // Before anything is reserved; the send job names only those still there when it goes (Q32).
  if (send.productsGone) return skipBeforeClaim(SKIP_REASON.NO_PRODUCTS, language);

  const settings = await messagingSettingsService.get(send.orgId, tx);
  const marketing = send.purpose !== SEND_PURPOSE.UTILITY;
  if (marketing) {
    await marketingTouchRepository.lock(tx, send.orgId, send.contactId);
    const counts = await marketingTouchRepository.counts(send.orgId, send.contactId, istWindowStarts(now), tx);
    if (!withinHowOften(counts, settings)) return skipBeforeClaim(SKIP_REASON.HOW_OFTEN, language);
  }

  if (firstOffer) {
    const claimed = send.released
      ? await audienceService.holdsFirstOffer(send.orgId, send.contactId, tx)
      : await audienceService.claimFirstOffer(send.orgId, send.contactId, tx);
    if (!claimed) return skipped(await firstOfferRefusal(tx, send.orgId, send.contactId), language);
  }

  if (!settings.limitSet) return held(HELD_REASON.LIMIT_NOT_SET, language);
  const month = istMonth(now);
  const cost = estimatePaise(template.category);
  if (!(await messagingSpendRepository.reserve(tx, send.orgId, month, cost, settings.limitPaise))) {
    const tellShop = await messagingSpendRepository.claimLimitNotice(tx, send.orgId, month);
    // The claim and the notice's job commit together, whichever sender hit the limit (hub-marketing Q5). The hub is
    // told from the job: its emit reads members on a second connection, which a burst at the limit would starve.
    if (tellShop) await enqueue(tx, limitNoticeSpec, { orgId: send.orgId, month });
    return held(HELD_REASON.LIMIT, language, tellShop);
  }

  if (marketing) {
    await marketingTouchRepository.record(tx, { orgId: send.orgId, contactId: send.contactId, channel: TOUCH_CHANNEL.WHATSAPP, sourceRef: send.sourceRef, at: now });
  }
  return { state: WA_SEND_STATE.QUEUED, reason: null, estimatePaise: cost, spendMonth: month, language, tellShop: false };
}

/** Whether a send names products and none is in the shop's WhatsApp catalogue now; read outside the admission transaction (Q32). */
async function productsGone(orgId: string, productIds: readonly string[]): Promise<boolean> {
  return productIds.length > 0 && (await whatsAppPort.onWhatsApp(orgId, productIds)).length === 0;
}

function answerOf(row: WhatsAppSendRow, tellShop = false): DeliverAnswer {
  if (row.state === WA_SEND_STATE.SKIPPED || row.state === WA_SEND_STATE.HELD) {
    if (isSkipReason(row.reason)) return { outcome: SEND_OUTCOME.SKIPPED, sendId: row.id, reason: row.reason };
    if (isHeldReason(row.reason)) return { outcome: SEND_OUTCOME.HELD, sendId: row.id, reason: row.reason, tellShop };
    throw new Error(`WhatsAppSend ${row.id} is ${row.state} with no known reason`);
  }
  return { outcome: SEND_OUTCOME.SENT_QUEUED, sendId: row.id, estimatePaise: row.estimatePaise };
}

/** Thrown inside a release transaction to roll it back without failing Send held. */
class Rollback extends Error {
  constructor(readonly stop: boolean) {
    super("rollback");
  }
}

const RELEASE_BATCH = 100;

/** The one door for every business-initiated WhatsApp message (social-selling/whatsapp-sending D1, Q12). */
export const whatsAppSendService = {
  /**
   * Checks consent, the how-often rule (marketing only) and the spending limit, writes the send row
   * and answers sent, skipped or held. A repeated `idempotencyKey` answers the first call's outcome.
   */
  async deliverByWhatsApp(input: DeliverByWhatsAppInput, now: Date = new Date()): Promise<DeliverAnswer> {
    const existing = await whatsAppSendRepository.byKey(input.orgId, input.idempotencyKey);
    if (existing) return answerOf(existing);
    const productIds = [...new Set(input.productIds ?? [])].slice(0, MAX_MESSAGE_PRODUCTS);
    const gone = await productsGone(input.orgId, productIds);
    try {
      return await prisma.$transaction(async (tx) => {
        if (!(await audienceService.isShopContact(input.orgId, input.contactId, tx))) throw new NotFoundError(CAMPAIGNS_COPY.contactNotFound);
        const { tellShop, ...admitted } = await admit(tx, { ...input, templateName: input.template.name, language: input.template.language, productsGone: gone }, now);
        const row = await whatsAppSendRepository.create(tx, {
          orgId: input.orgId,
          contactId: input.contactId,
          templateName: input.template.name,
          values: input.values,
          purpose: input.purpose,
          sourceRef: input.sourceRef,
          idempotencyKey: input.idempotencyKey,
          quickReplies: input.quickReplies ?? [],
          productIds,
          ...admitted,
        });
        if (row.state === WA_SEND_STATE.QUEUED) await enqueue(tx, waSendSpec, { orgId: row.orgId, sendId: row.id });
        return answerOf(row, tellShop);
      });
    } catch (error) {
      // Two calls with one key raced: the loser's reservation rolled back; answer the winner's row.
      if (!isUniqueViolation(error, "idempotencyKey")) throw error;
      const winner = await whatsAppSendRepository.byKey(input.orgId, input.idempotencyKey);
      if (!winner) throw error;
      return answerOf(winner);
    }
  },

  /** The answer an earlier call with this key got, or null when none was made; writes nothing. */
  async earlier(orgId: string, idempotencyKey: string): Promise<DeliverAnswer | null> {
    const row = await whatsAppSendRepository.byKey(orgId, idempotencyKey);
    return row ? answerOf(row) : null;
  },

  /**
   * Withdraws a held send whose message went by email instead, so Send held never repeats it (hub-marketing D1, Q3).
   * False when a release moved it first.
   */
  async withdrawHeld(orgId: string, sendId: string): Promise<boolean> {
    return whatsAppSendRepository.withdrawHeld(orgId, sendId, SKIP_REASON.FELL_TO_EMAIL);
  },

  /** Marketing touches per buyer per shop today and this IST week, across channels (Q12). */
  async whatsAppCounts(orgId: string, contactId: string, now: Date = new Date()): Promise<TouchCounts> {
    return marketingTouchRepository.counts(orgId, contactId, istWindowStarts(now));
  },

  /** Releases held sends oldest first, re-running every check; stops at the first that is held again (D4). */
  async sendHeld(orgId: string, actorId: string, now: Date = new Date()): Promise<SendHeldResult> {
    let queued = 0;
    let skippedCount = 0;
    let stop = false;
    while (!stop) {
      const batch = await whatsAppSendRepository.held(orgId, RELEASE_BATCH);
      if (batch.length === 0) break;
      let moved = 0;
      for (const row of batch) {
        try {
          const gone = await productsGone(row.orgId, row.productIds);
          const state = await prisma.$transaction(async (tx) => {
            const { tellShop: _ignored, ...next } = await admit(tx, { ...row, purpose: row.purpose as SendPurpose, productsGone: gone, released: true }, now);
            if (next.state === WA_SEND_STATE.HELD) throw new Rollback(true);
            if (!(await whatsAppSendRepository.release(tx, row.id, next))) throw new Rollback(false);
            if (next.state === WA_SEND_STATE.QUEUED) await enqueue(tx, waSendSpec, { orgId: row.orgId, sendId: row.id });
            return next.state;
          });
          moved += 1;
          if (state === WA_SEND_STATE.QUEUED) queued += 1;
          else skippedCount += 1;
        } catch (error) {
          if (!(error instanceof Rollback)) throw error;
          if (error.stop) {
            stop = true;
            break;
          }
        }
      }
      if (moved === 0) break;
    }
    const stillHeld = await whatsAppSendRepository.countHeld(orgId);
    await recordAdminAction({ adminId: actorId, action: "WHATSAPP_HELD_SENT", resource: "WhatsAppSend", resourceId: orgId, metadata: { queued, skipped: skippedCount, stillHeld } });
    return { queued, skipped: skippedCount, stillHeld };
  },

  /** Whether Meta delivered this send (order-updates D3); false while it is still on its way. */
  async reached(orgId: string, sendId: string): Promise<boolean> {
    return whatsAppSendRepository.reached(orgId, sendId);
  },

  /** This IST month's order updates on WhatsApp, for the Notifications card (order-updates R1, D2). */
  async orderUpdatesThisMonth(orgId: string, now: Date = new Date()): Promise<OrderUpdateMonthDTO> {
    return whatsAppSendRepository.monthOf(orgId, ORDER_UPDATE_SOURCE, istMonth(now));
  },

  /** This IST month's spend against the limit, and how many sends wait (R8; ux.md spend card). */
  async spendThisMonth(orgId: string, now: Date = new Date()): Promise<MonthSpendDTO> {
    const month = istMonth(now);
    const [spend, settings, heldCount] = await Promise.all([
      messagingSpendRepository.forMonth(orgId, month),
      messagingSettingsService.get(orgId),
      whatsAppSendRepository.countHeld(orgId),
    ]);
    return {
      month,
      spentPaise: spend?.spentPaise ?? 0,
      reservedPaise: spend?.reservedPaise ?? 0,
      limitPaise: settings.limitPaise,
      heldCount,
    };
  },

  /** Whether every paid send is held this IST month: the one rule each card asks (R2; demand-alerts Q23). */
  async atLimit(orgId: string, now: Date = new Date()): Promise<boolean> {
    const [spend, settings] = await Promise.all([messagingSpendRepository.forMonth(orgId, istMonth(now)), messagingSettingsService.get(orgId)]);
    return atSpendingLimit(settings.limitSet, { spentPaise: spend?.spentPaise ?? 0, reservedPaise: spend?.reservedPaise ?? 0, limitPaise: settings.limitPaise });
  },
};
