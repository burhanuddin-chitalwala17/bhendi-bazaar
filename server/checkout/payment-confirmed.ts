import { orderRepository } from "@server/checkout/order.repository";
import { prisma } from "@server/shared/prisma";

/**
 * What happens once an order's money is real.
 *
 * Reached exactly once per order, because the caller is the conditional transition that flips
 * `paymentStatus` (payment-confirmation D3) — not whichever route happened to notice.
 *
 * Its own module because it is where other domains meet: the ledger records what each org
 * earned, and notifications is told the receipt and each shop's confirmation (the buyer's address
 * resolved by `buyer-contact.ts`). Leaving it inside `order.service.ts` made those reasons for the
 * order service to change, which is what
 * [ADR-0036](../../docs/adr/0036-a-files-reasons-to-change-are-a-decision.md) is about. The
 * imports stay deferred: none of this is on the path of creating an order.
 *
 * **Nothing here may throw.** The gateway has already taken the money, so refusing to confirm an
 * order over a bookkeeping row or an unsent email is the worse outcome. Fulfilment is
 * deliberately *not* triggered here either: booking is a placeholder until
 * shipping-fulfilment (`planning-archive-2026-11-25:docs/specs/shipping-fulfilment/`), and a failed booking must never
 * look like a failed payment.
 */
export async function onPaymentConfirmed(orderId: string): Promise<void> {
  const order = await orderRepository.findById(orderId);
  if (!order) return;

  // What each organisation earned, recorded now that the money is real
  // (org-payouts D5). Idempotent per (order, org), so a replayed confirmation
  // cannot pay an organisation twice.
  //
  // A failure here must not unwind a confirmed payment — the gateway has already
  // taken the money, so refusing to confirm an order over a bookkeeping row is the
  // worse outcome. It therefore does not throw.
  //
  // What that leaves is a gap, and a gap living only in a log line is one nobody
  // finds. So the omission is queryable: `paidOrdersMissingEntries` returns exactly
  // these orders, the nightly reconcile sweep writes them, and the payout console
  // shows the count. The log is a breadcrumb, not the safety net.
  try {
    const { ledgerService } = await import("@server/payouts/ledger.service");
    await ledgerService.recordSale(orderId);
  } catch (error) {
    console.error(
      `[onPaymentConfirmed] ledger entry not written for order ${orderId} — the reconcile sweep will pick it up`,
      error
    );
  }

  // Deliberately nothing here for the wishlist: a purchase does not clear a wish.
  // Only the heart removes a saved product, so someone who bought one as a gift
  // still has theirs saved, and a cancelled order needs nothing put back.

  // The checkout box (audience D1, Q8): consent is earned by the payment, so it is handed on here and
  // only here; an abandoned checkout records nothing. Checkout never imports audience.
  try {
    const { checkoutOptInOf } = await import("@server/checkout/offers-consent");
    if (order.offersConsent) {
      const { resolveBuyerEmail } = await import("@server/checkout/buyer-contact");
      const optIn = checkoutOptInOf(order, await resolveBuyerEmail(order.address, order.userId));
      if (optIn) {
        const { enqueue } = await import("@server/shared/jobs/jobs.enqueue");
        const { checkoutOptInSpec } = await import("@server/shared/jobs/checkout-opt-in.job");
        await prisma.$transaction((tx) => enqueue(tx, checkoutOptInSpec, optIn));
      }
    }
  } catch (error) {
    console.error(`[onPaymentConfirmed] offers consent not handed on for order ${orderId}`, error);
  }

  // The receipt and each shop's "confirmed", on the hub (order-updates D1). This transition is reached once per
  // order, and the event keys make a repeat harmless as well. The worker sends; a failure here unwinds nothing.
  try {
    await writeOrderEvents(order);
  } catch (error) {
    console.error(`[onPaymentConfirmed] receipt not written for order ${orderId} — the receipt sweep will pick it up`, error);
  }
}

export const receiptKey = (orderId: string) => `order:${orderId}:receipt`;

type PaidOrder = NonNullable<Awaited<ReturnType<typeof orderRepository.findById>>>;

/** The receipt once per order and "confirmed" once per shop, in one transaction; false when there is no one to tell. */
export async function writeOrderEvents(order: PaidOrder): Promise<boolean> {
  if (!order.address) return false;
  const { resolveBuyerEmail } = await import("@server/checkout/buyer-contact");
  const recipientEmail = await resolveBuyerEmail(order.address, order.userId);
  if (!recipientEmail) {
    // Order creation requires an email for guests and falls back to the account email for signed-in buyers,
    // so this should be unreachable: if it fires, an order got through with no way to tell the buyer.
    console.error(`[onPaymentConfirmed] order ${order.code} has no resolvable email — confirmation not sent`);
    return false;
  }
  const shopIds = [...new Set(order.shipments.map((s) => s.orgId))];
  if (!shopIds.length) return false;
  const { notificationsService } = await import("@server/notifications/notifications.service");
  const { NOTIFICATION_AUDIENCE, ORDER_EVENT_KIND } = await import("@server/notifications/notification.types");
  const toBuyer = { audience: NOTIFICATION_AUDIENCE.BUYER, recipientRef: recipientEmail, facts: { orderId: order.id } };
  await prisma.$transaction(async (tx) => {
    // One receipt per order; it names the first parcel's shop because an event belongs to one (Q7).
    await notificationsService.emit(tx, { ...toBuyer, kind: ORDER_EVENT_KIND.RECEIPT, orgId: shopIds[0], eventKey: receiptKey(order.id) });
    for (const orgId of shopIds) {
      await notificationsService.emit(tx, { ...toBuyer, kind: ORDER_EVENT_KIND.CONFIRMED, orgId, eventKey: `order:${order.id}:confirmed:${orgId}` });
    }
  });
  return true;
}
