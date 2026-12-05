import { MESSAGE_CATEGORY } from "@server/campaigns/campaigns.types";
import { estimatePaise } from "@server/campaigns/rates";

/** About a month of an alert: the people its last 30 days of triggers named, scaled to those opted in, at the marketing rate (D4, Q21). */
export function monthEstimatePaise(reach30: number, audience: { people: number; optedIn: number }): number {
  if (audience.people === 0) return 0;
  const messages = Math.ceil((reach30 * Math.min(audience.optedIn, audience.people)) / audience.people);
  const paise = estimatePaise(MESSAGE_CATEGORY.MARKETING, messages);
  // Shown in whole rupees: rounded up, so the estimate never reads below the charge.
  return paise + ((100 - (paise % 100)) % 100);
}

/** An order counts for an alert the buyer ordered its product within this long after it was sent (Q20). */
export const ORDER_WINDOW_MS = 48 * 60 * 60 * 1000;

export interface AlertSend {
  eventKey: string;
  /** When it reached the buyer: the SENT delivery's time. */
  at: Date;
  phone: string | null;
  email: string | null;
  /** The products it was about; null means any of the shop's (a cart's lines are gone once it is ordered). */
  productIds: readonly string[] | null;
}

export interface BuyerOrder {
  id: string;
  code: string;
  at: Date;
  phone: string | null;
  email: string | null;
  productIds: readonly string[];
}

const sameBuyer = (s: AlertSend, o: BuyerOrder) => (s.phone !== null && s.phone === o.phone) || (s.email !== null && s.email === o.email);

/**
 * Each order to at most one alert: the latest one sent to the same buyer, about a product it bought, in the 48 hours
 * before it (Q20). Answers the orders per alert's event key.
 */
export function attributeOrders(sends: readonly AlertSend[], orders: readonly BuyerOrder[]): Map<string, BuyerOrder[]> {
  const byKey = new Map<string, BuyerOrder[]>();
  for (const order of orders) {
    let best: AlertSend | null = null;
    for (const send of sends) {
      const gap = order.at.getTime() - send.at.getTime();
      if (gap <= 0 || gap > ORDER_WINDOW_MS || !sameBuyer(send, order)) continue;
      if (send.productIds !== null && !send.productIds.some((id) => order.productIds.includes(id))) continue;
      if (!best || send.at > best.at || (send.at.getTime() === best.at.getTime() && send.eventKey > best.eventKey)) best = send;
    }
    if (best) byKey.set(best.eventKey, [...(byKey.get(best.eventKey) ?? []), order]);
  }
  return byKey;
}
