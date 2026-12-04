import { orderRepository } from "@server/checkout/order.repository";
import { receiptKey, writeOrderEvents } from "@server/checkout/payment-confirmed";
import { notificationsService } from "@server/notifications/notifications.service";

const MINUTE_MS = 60_000;
/** Past the confirmation's own write, which follows the paid transition within seconds. */
export const RECEIPT_SWEEP_AFTER_MINUTES = 10;
/** Every hourly run gets two days of chances; an older order's buyer is better left than sent a late receipt. */
export const RECEIPT_SWEEP_WINDOW_HOURS = 48;
const PAGE = 500;

/**
 * The receipt a crash lost between the paid transition and its events (order-updates Q10): each paid order
 * in the window with no `order:<id>:receipt` event gets its events written again. The keys make a repeat,
 * or a race with the confirmation itself, write nothing. Payment state is only read here.
 */
export async function sweepMissingReceipts(now = new Date()): Promise<{ examined: number; written: number }> {
  const after = new Date(now.getTime() - RECEIPT_SWEEP_WINDOW_HOURS * 60 * MINUTE_MS);
  const before = new Date(now.getTime() - RECEIPT_SWEEP_AFTER_MINUTES * MINUTE_MS);
  let examined = 0;
  let written = 0;
  let cursor: { paidAt: Date; id: string } | null = null;
  for (;;) {
    const page = await orderRepository.paidBetween(after, before, cursor, PAGE);
    if (page.length === 0) break;
    examined += page.length;
    cursor = page[page.length - 1];
    const ids = page.map((r) => r.id);
    const had = await notificationsService.writtenAmong(ids.map(receiptKey));
    for (const id of ids.filter((i) => !had.has(receiptKey(i)))) {
      try {
        const order = await orderRepository.findById(id);
        if (order && (await writeOrderEvents(order))) written += 1;
      } catch (error) {
        console.error(`[receipt-sweep] receipt not written for order ${id}`, error);
      }
    }
    if (ids.length < PAGE) break;
  }
  return { examined, written };
}
