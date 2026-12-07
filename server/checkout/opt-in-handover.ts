import { orderRepository } from "@server/checkout/order.repository";
import { resolveBuyerEmail } from "@server/checkout/buyer-contact";
import { checkoutOptInOf } from "@server/checkout/offers-consent";
import { checkoutOptInSpec } from "@server/shared/jobs/checkout-opt-in.job";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { prisma } from "@server/shared/prisma";

const MINUTE_MS = 60_000;
/** Past the confirmation's own hand-over, which follows the paid transition within seconds. */
export const OPT_IN_SWEEP_AFTER_MINUTES = 10;
/** The receipt sweep's window, so one index range serves both (order-updates Q11). */
export const OPT_IN_SWEEP_WINDOW_HOURS = 48;
const PAGE = 500;

type PaidOrder = NonNullable<Awaited<ReturnType<typeof orderRepository.findById>>>;

/**
 * Hands a paid order's ticked box to audience (audience D1, Q38): the order is marked and the job queued in one
 * transaction, so a mark always has its job and a second caller (the sweep racing the confirmation) queues nothing.
 */
export async function handOnOptIn(order: PaidOrder): Promise<boolean> {
  if (!order.offersConsent) return false;
  const optIn = checkoutOptInOf(order, await resolveBuyerEmail(order.address, order.userId));
  return prisma.$transaction(async (tx) => {
    if (!(await orderRepository.markOptInHanded(order.id, tx))) return false;
    // Nothing to hand (no shop, no version) is still handed: the sweep has no reason to come back.
    if (optIn) await enqueue(tx, checkoutOptInSpec, optIn);
    return optIn !== null;
  });
}

/** The hand-over a failure at payment lost: ticked orders paid 10 minutes to 48 hours ago and never handed (audience Q38). */
export async function sweepLostOptIns(now = new Date()): Promise<{ examined: number; queued: number }> {
  const after = new Date(now.getTime() - OPT_IN_SWEEP_WINDOW_HOURS * 60 * MINUTE_MS);
  const before = new Date(now.getTime() - OPT_IN_SWEEP_AFTER_MINUTES * MINUTE_MS);
  let examined = 0;
  let queued = 0;
  let cursor: { paidAt: Date; id: string } | null = null;
  for (;;) {
    const page = await orderRepository.optInsNotHandedBetween(after, before, cursor, PAGE);
    if (page.length === 0) break;
    examined += page.length;
    cursor = page[page.length - 1];
    for (const { id } of page) {
      try {
        const order = await orderRepository.findById(id);
        if (order && (await handOnOptIn(order))) queued += 1;
      } catch (error) {
        console.error(`[opt-in-sweep] offers consent not handed on for order ${id}`, error);
      }
    }
    if (page.length < PAGE) break;
  }
  return { examined, queued };
}
