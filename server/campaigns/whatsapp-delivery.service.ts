import type { Prisma } from "@prisma/client";

import { audienceService } from "@server/audience/audience.service";
import { SOCIAL_ERROR } from "@server/channels/conversation-source.types";
import { socialOwners } from "@server/channels/social-owners.service";
import { whatsAppPort } from "@server/channels/whatsapp-port.service";
import { enqueue } from "@server/shared/jobs";
import { prisma } from "@server/shared/prisma";
import { MESSAGE_STATUS, PRICING_CATEGORY, type FactOf, type PricingCategory } from "@server/shared/social-events/facts";
import { MESSAGE_CATEGORY, TEMPLATE_LANGUAGE, WA_FAIL_REASON, type TemplateLanguage, WA_SEND_STATE, type WaFailReason, type WaSendState } from "./campaigns.types";
import { messagingSpendRepository } from "./messaging-spend.repository";
import { WHATSAPP_RATES } from "./rates";
import { LANGUAGE_CODE, PRODUCT_SECTION_TITLE } from "./templates";
import { waSendSpec } from "./wa-send.job";
import { whatsAppSendRepository, type WhatsAppSendJobRow } from "./whatsapp-send.repository";

/**
 * Taking a queued send to Meta and settling what it cost (whatsapp-sending D2, Q11). The row's state is
 * the lock: CLAIMED while Meta is called, outside any transaction. A duplicate is worse than a gap
 * (ADR-0090): only Meta's "nothing went" is asked again, and a lost answer is never re-sent.
 */

/** Tries on Meta's "slow down" or "unavailable" before the send is given up as LIMIT. */
export const MAX_ATTEMPTS = 5;
/** A busy lane (the inbox is sending) is asked again this soon; it costs no attempt. */
const BUSY_SECONDS = 5;
const RETRY_SECONDS = 60;
/** A send whose answer was lost and that no status settled by then counts at its estimate (Q24). */
export const UNCERTAIN_SETTLE_HOURS = 48;


/** Meta's error codes on a failed status, in our words (D2). */
const FAIL_FOR_CODE: Record<number, WaFailReason> = {
  131026: WA_FAIL_REASON.NOT_ON_WHATSAPP,
  131049: WA_FAIL_REASON.NOT_DELIVERED,
  131050: WA_FAIL_REASON.NOT_DELIVERED,
  130429: WA_FAIL_REASON.LIMIT,
  131048: WA_FAIL_REASON.LIMIT,
  131056: WA_FAIL_REASON.LIMIT,
};

const STATE_FOR_STATUS: Record<string, WaSendState> = {
  [MESSAGE_STATUS.SENT]: WA_SEND_STATE.SENT,
  [MESSAGE_STATUS.DELIVERED]: WA_SEND_STATE.DELIVERED,
  [MESSAGE_STATUS.READ]: WA_SEND_STATE.READ,
  [MESSAGE_STATUS.FAILED]: WA_SEND_STATE.FAILED,
};

/**
 * What a delivered message cost, in paise (Q11, Q23): Meta's category's rate when it bills, nothing
 * when it says it does not, the estimate when it does not say.
 */
export function actualPaise(pricing: { category: PricingCategory | null; billable: boolean | null }, estimatePaise: number): number {
  if (pricing.billable === false) return 0;
  if (pricing.category === PRICING_CATEGORY.MARKETING) return WHATSAPP_RATES.paisePerMessage[MESSAGE_CATEGORY.MARKETING];
  if (pricing.category === PRICING_CATEGORY.UTILITY) return WHATSAPP_RATES.paisePerMessage[MESSAGE_CATEGORY.UTILITY];
  if (pricing.category === PRICING_CATEGORY.SERVICE) return 0;
  return estimatePaise;
}

/** The template's blanks as Meta's named parameters: lower-case names, values as text (Q22). */
export function namedValues(values: Prisma.JsonValue): Array<{ name: string; text: string }> {
  if (!values || typeof values !== "object" || Array.isArray(values)) return [];
  return Object.entries(values)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([name, v]) => ({ name: name.toLowerCase(), text: String(v) }));
}

/** Settles the row's reservation to `actual`, once; the month's spend moves in the same transaction. */
async function settle(tx: Prisma.TransactionClient, id: string, actual: number, at: Date): Promise<void> {
  const row = await whatsAppSendRepository.settle(tx, id, actual, at);
  if (row?.spendMonth) await messagingSpendRepository.settle(tx, row.orgId, row.spendMonth, row.estimatePaise, actual);
}

const later = (seconds: number) => new Date(Date.now() + seconds * 1000);

async function again(orgId: string, sendId: string, seconds: number): Promise<void> {
  await prisma.$transaction((tx) => enqueue(tx, waSendSpec, { orgId, sendId }, { startAfter: later(seconds) }));
}

async function failClaimed(id: string, reason: WaFailReason, at: Date): Promise<void> {
  await prisma.$transaction(async (tx) => {
    if (await whatsAppSendRepository.fail(tx, id, reason)) await settle(tx, id, 0, at);
  });
}

function failReasonForError(error: string): WaFailReason {
  if (error === SOCIAL_ERROR.AUTH || error === SOCIAL_ERROR.PERMISSION) return WA_FAIL_REASON.NOT_CONNECTED;
  if (error === SOCIAL_ERROR.UNDELIVERABLE) return WA_FAIL_REASON.NOT_ON_WHATSAPP;
  if (error === SOCIAL_ERROR.RATE_LIMITED) return WA_FAIL_REASON.LIMIT;
  return WA_FAIL_REASON.REFUSED;
}

const RETRYABLE = new Set<string>([SOCIAL_ERROR.RATE_LIMITED, SOCIAL_ERROR.UNAVAILABLE]);

async function send(row: WhatsAppSendJobRow, now: Date): Promise<void> {
  const address = await audienceService.whatsAppAddress(row.orgId, row.contactId);
  const to = address?.phoneE164 ? { phone: address.phoneE164.replace(/^\+/, "") } : address?.bsuid ? { bsuid: address.bsuid } : null;
  if (!to) return failClaimed(row.id, WA_FAIL_REASON.NO_NUMBER, now);

  const language: TemplateLanguage = row.language === TEMPLATE_LANGUAGE.HI ? TEMPLATE_LANGUAGE.HI : TEMPLATE_LANGUAGE.EN;
  // Named as they are in the catalogue now; one gone since admission is left out, all gone is never sent (Q32).
  const items = row.productIds.length > 0 ? await whatsAppPort.onWhatsApp(row.orgId, row.productIds) : [];
  if (row.productIds.length > 0 && items.length === 0) return failClaimed(row.id, WA_FAIL_REASON.NO_PRODUCTS, now);

  const outcome = await whatsAppPort.sendTemplate(row.orgId, {
    to,
    name: row.templateName,
    language: LANGUAGE_CODE[language],
    values: namedValues(row.values),
    quickReplies: row.quickReplies,
    ...(items.length > 0 ? { products: { title: PRODUCT_SECTION_TITLE[language], retailerIds: items.map((i) => i.retailerId) } } : {}),
    callbackRef: row.id,
  });
  switch (outcome.outcome) {
    case "sent":
      return whatsAppSendRepository.sent(row.id, outcome.platformMessageId, now);
    case "busy":
      await whatsAppSendRepository.requeue(row.id, false);
      return again(row.orgId, row.id, BUSY_SECONDS);
    case "uncertain":
      await whatsAppSendRepository.uncertain(row.id, now);
      return again(row.orgId, row.id, UNCERTAIN_SETTLE_HOURS * 3600);
    case "not-sent":
      if (RETRYABLE.has(outcome.error) && row.attempts + 1 < MAX_ATTEMPTS) {
        await whatsAppSendRepository.requeue(row.id, true);
        return again(row.orgId, row.id, outcome.retryAfterSeconds ?? RETRY_SECONDS);
      }
      return failClaimed(row.id, failReasonForError(outcome.error), now);
  }
}

export const whatsAppDelivery = {
  /** The job's step for one row: send a queued one, or settle one whose answer was lost and never told. */
  async run(orgId: string, sendId: string, now: Date = new Date()): Promise<void> {
    const row = await whatsAppSendRepository.forJob(orgId, sendId);
    if (!row) return;
    if (row.state === WA_SEND_STATE.UNCERTAIN) {
      if (row.settledAt || now.getTime() - row.updatedAt.getTime() < UNCERTAIN_SETTLE_HOURS * 3600_000) return;
      // Meta may have charged: the cap never counts less than it could have cost.
      await prisma.$transaction((tx) => settle(tx, row.id, row.estimatePaise, now));
      return;
    }
    if (row.state !== WA_SEND_STATE.QUEUED) return;
    if (!(await whatsAppSendRepository.claim(row.id))) return;
    await send({ ...row, state: WA_SEND_STATE.CLAIMED }, now);
  },

  /**
   * Meta's statuses for our template sends, matched by the row id Meta echoes (ADR-0090) and only for
   * the shop that holds the connection. Moves state forward, and settles spend once (D2).
   */
  async statuses(facts: ReadonlyArray<FactOf<"message-status">>, now: Date = new Date()): Promise<void> {
    const ours = facts.filter((f) => f.callbackRef);
    if (ours.length === 0) return;
    const owners = await socialOwners.of([...new Set(ours.map((f) => f.connectionId))]);
    for (const fact of ours) {
      const owner = owners.get(fact.connectionId);
      const state = STATE_FOR_STATUS[fact.status];
      if (!owner || !state || !fact.callbackRef) continue;
      const row = await whatsAppSendRepository.forJob(owner.orgId, fact.callbackRef);
      if (!row) continue;
      await prisma.$transaction(async (tx) => {
        const failReason = state === WA_SEND_STATE.FAILED ? (fact.errorCode !== null ? FAIL_FOR_CODE[fact.errorCode] : undefined) ?? WA_FAIL_REASON.REFUSED : null;
        await whatsAppSendRepository.advance(tx, row.id, state, { failReason, platformMessageId: fact.messageId || undefined });
        if (state === WA_SEND_STATE.FAILED) return settle(tx, row.id, 0, now);
        // Meta charges per delivered message: read implies delivered, so either settles it.
        if (state === WA_SEND_STATE.DELIVERED || state === WA_SEND_STATE.READ) {
          await settle(tx, row.id, actualPaise({ category: fact.pricingCategory, billable: fact.billable }, row.estimatePaise), now);
        }
      });
    }
  },
};
