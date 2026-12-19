import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { istMonthWindow } from "@server/shared/ist-windows";
import { aiSettings } from "@server/content/ai-settings";
import { writingRepository } from "@server/content/writing.repository";
import { enhancementRepository } from "@server/content/enhancement.repository";
import { writingPort, type PreparedWriting, type Reserved } from "@server/content/writing/port";

/**
 * One spend guard for every AI call (ai-listing-assist trd D9, D13; ADR-0089 D5). Under one shop's
 * lock it refuses, in order, with a typed reason; across shops nothing is locked, so a platform
 * limit is passed by at most one reserved call per shop (hld.md D6).
 */

export const SPEND_KIND = { WRITING: "writing", IMAGE: "image" } as const;
export type SpendKind = (typeof SPEND_KIND)[keyof typeof SPEND_KIND];

export const SPEND_REFUSAL = {
  /** The platform's AI listing off switch. */
  PLATFORM_OFF: "PLATFORM_OFF",
  /** This shop's own writing money this IST month. */
  SHOP_MONEY: "SHOP_MONEY",
  /** Every shop's writing this IST month. */
  LISTING_MONTH: "LISTING_MONTH",
  /** Every shop's image enhancement this IST month. */
  IMAGE_MONTH: "IMAGE_MONTH",
  /** Writing and image enhancement together this IST month. */
  CEILING: "CEILING",
} as const;
export type SpendRefusalReason = (typeof SPEND_REFUSAL)[keyof typeof SPEND_REFUSAL];

export class SpendRefused extends Error {
  constructor(
    readonly reason: SpendRefusalReason,
    /** When a monthly limit lifts: the first instant of next IST month. Null for the off switch. */
    readonly pausedUntil: Date | null,
  ) {
    super(`AI spend refused: ${reason}`);
    this.name = "SpendRefused";
  }
}

export interface SpendCheck {
  orgId: string;
  kind: SpendKind;
  /** The most this call can cost. An image's in-flight runs count only once their cost is recorded (Q39). */
  worstPaise: number;
  now: Date;
}

/** The one place the per-shop key is made; held until the caller's transaction ends. */
export async function lockShop(tx: Prisma.TransactionClient, orgId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ai-spend:${orgId}`}))`;
}

/** Reached already, or would be passed by this call. */
const over = (spent: number, worst: number, limit: number) => spent >= limit || spent + worst > limit;

async function monthSpend(tx: Prisma.TransactionClient, orgId: string, now: Date) {
  const month = istMonthWindow(now);
  const [writing, images] = await Promise.all([
    writingRepository.spendPaise(month, orgId, tx),
    enhancementRepository.sumCostPaise(month, tx),
  ]);
  return { month, writing, images };
}

/** Call after `lockShop`, in the same transaction; throws `SpendRefused`, which rolls it back. */
export async function assertWithin(tx: Prisma.TransactionClient, check: SpendCheck): Promise<void> {
  const settings = aiSettings();
  if (check.kind === SPEND_KIND.WRITING && !settings.aiListingEnabled) throw new SpendRefused(SPEND_REFUSAL.PLATFORM_OFF, null);
  const { month, writing, images } = await monthSpend(tx, check.orgId, check.now);
  const refuse = (reason: SpendRefusalReason) => new SpendRefused(reason, month.end);
  if (check.kind === SPEND_KIND.WRITING) {
    if (over(writing.shop, check.worstPaise, settings.shopMonthlyPaise)) throw refuse(SPEND_REFUSAL.SHOP_MONEY);
    if (over(writing.platform, check.worstPaise, settings.listingMonthlyPaise)) throw refuse(SPEND_REFUSAL.LISTING_MONTH);
  } else if (over(images, check.worstPaise, settings.imageMonthlyPaise)) {
    throw refuse(SPEND_REFUSAL.IMAGE_MONTH);
  }
  if (over(writing.platform + images, check.worstPaise, settings.ceilingPaise)) throw refuse(SPEND_REFUSAL.CEILING);
}

/** Lock, check at the prepared call's reservation, and insert its RESERVED row: one transaction's work. */
export async function reserve(tx: Prisma.TransactionClient, prepared: PreparedWriting, now: Date = prepared.at): Promise<Reserved> {
  const orgId = prepared.request.orgId;
  // A replay of a reserved call costs nothing more, so it is never refused (trd D12).
  const existing = await writingRepository.findByKey(prepared.idempotencyKey, tx);
  if (existing) return { row: existing, created: false };
  await lockShop(tx, orgId);
  await assertWithin(tx, { orgId, kind: SPEND_KIND.WRITING, worstPaise: prepared.reservedPaise, now });
  return await writingPort.reserve(prepared, tx);
}

/**
 * When image enhancement is paused by a platform limit, for its usage line before a tap (trd D13):
 * the first of next IST month, or null. A read without the lock; the run itself asks under it.
 */
export async function imagesPausedUntil(now: Date): Promise<Date | null> {
  const settings = aiSettings();
  const { month, writing, images } = await monthSpend(prisma, "", now);
  const paused = images >= settings.imageMonthlyPaise || writing.platform + images >= settings.ceilingPaise;
  return paused ? month.end : null;
}

/**
 * Whether a writing call would be refused now, before a tap, for the usage line (trd D16): the same limits as
 * `assertWithin` with nothing yet to add, read without the lock. The call itself asks again under it.
 */
async function writingStanding(orgId: string, now: Date): Promise<{ refusal: SpendRefusalReason; pausedUntil: Date | null } | null> {
  const settings = aiSettings();
  if (!settings.aiListingEnabled) return { refusal: SPEND_REFUSAL.PLATFORM_OFF, pausedUntil: null };
  const { month, writing, images } = await monthSpend(prisma, orgId, now);
  const refused = (refusal: SpendRefusalReason) => ({ refusal, pausedUntil: month.end });
  if (over(writing.shop, 0, settings.shopMonthlyPaise)) return refused(SPEND_REFUSAL.SHOP_MONEY);
  if (over(writing.platform, 0, settings.listingMonthlyPaise)) return refused(SPEND_REFUSAL.LISTING_MONTH);
  if (over(writing.platform + images, 0, settings.ceilingPaise)) return refused(SPEND_REFUSAL.CEILING);
  return null;
}

export const spendGuard = { lockShop, assertWithin, reserve, imagesPausedUntil, writingStanding };
