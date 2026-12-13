import { orderRepository } from "@server/checkout/order.repository";
import { normalizePhone, splitPhone } from "@server/shared/phone";
import { ORDER_STATUS, type ShopBuyerOrderDTO } from "@server/checkout/order.types";
import { adminOrderRepository } from "@server/checkout/admin.order.repository";
import { summariseParcels } from "@server/checkout/parcel-summary";

const field = (address: unknown, key: "mobile" | "email"): string | null => {
  if (!address || typeof address !== "object" || !(key in address)) return null;
  const value = (address as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

/**
 * Who bought from a shop, by the keys a shop's contact carries: the order's number (E.164) and email
 * (lower-cased). Paid orders only (audience Q17: "bought from", "last order within N days").
 */
export const shopBuyersService = {
  async keys(orgId: string, criteria: { categoryIds?: string[]; since?: Date }): Promise<{ phones: string[]; emails: string[] }> {
    const addresses = await orderRepository.buyerAddressesForOrg(orgId, criteria);
    const phones = new Set<string>();
    const emails = new Set<string>();
    for (const address of addresses) {
      const mobile = field(address, "mobile");
      const phone = mobile ? normalizePhone(mobile) : null;
      if (phone) phones.add(phone);
      const email = field(address, "email");
      if (email) emails.add(email.toLowerCase());
    }
    return { phones: [...phones], emails: [...emails] };
  },

  /**
   * A buyer's recent paid orders with this shop's parcels (inbox-core Q28, Q31): by the number they wrote from, and
   * the orders the chat's checkout links became. Older addresses kept the national number, and WhatsApp sends E.164
   * without its `+`, so each spelling is asked. `fromLink` when only a link ties the order to the chat: a forwarded
   * link can be paid by someone else (checkout-links Q9).
   */
  async recentOrders(orgId: string, buyer: { phone: string | null; linkOrderIds: readonly string[] }, take = 5): Promise<ShopBuyerOrderDTO[]> {
    const e164 = buyer.phone ? (normalizePhone(buyer.phone) ?? normalizePhone(`+${buyer.phone.replace(/^\+/, "")}`)) : null;
    const spellings = e164 ? [...new Set([e164, e164.slice(1), splitPhone(e164).national])] : [];
    const rows = await adminOrderRepository.shopOrdersForBuyer(orgId, { mobiles: spellings, ids: buyer.linkOrderIds }, take);
    return rows.map((row) => {
      const mobile = row.address && typeof row.address === "object" && "mobile" in row.address ? row.address.mobile : null;
      return {
        id: row.id,
        code: row.code,
        placedAt: (row.paidAt ?? row.createdAt).toISOString(),
        // The shop's own parcels, not the order's summary of every shop's (order-fulfilment D4).
        status: summariseParcels(row.shipments.map((s) => s.status)) ?? ORDER_STATUS.CONFIRMED,
        fromLink: !(typeof mobile === "string" && spellings.includes(mobile)),
      };
    });
  },

  /**
   * The shop's paid orders since `since`, each with the buyer's number and email in a contact's form and the shop's
   * products it bought: what demand-alerts matches to the alerts a buyer was sent (demand-alerts Q20).
   */
  async ordersSince(orgId: string, since: Date): Promise<Array<{ id: string; code: string; at: Date; phone: string | null; email: string | null; productIds: string[] }>> {
    const orders = await orderRepository.paidOrdersForOrg(orgId, since);
    return orders.map((o) => {
      const mobile = field(o.address, "mobile");
      return { id: o.id, code: o.code, at: o.createdAt, phone: mobile ? normalizePhone(mobile) : null, email: field(o.address, "email")?.trim().toLowerCase() ?? null, productIds: o.productIds };
    });
  },
};
