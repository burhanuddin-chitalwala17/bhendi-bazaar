import { orderRepository } from "@server/checkout/order.repository";
import { normalizePhone, splitPhone } from "@server/shared/phone";
import type { OrderStatus, ShopBuyerOrderDTO } from "@server/checkout/order.types";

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
   * A buyer's recent paid orders from this shop, by the number they wrote from (inbox-core Q28). Older
   * addresses kept the national number, and WhatsApp sends E.164 without its `+`, so each spelling is asked.
   */
  async recentOrders(orgId: string, phone: string, take = 5): Promise<ShopBuyerOrderDTO[]> {
    const e164 = normalizePhone(phone) ?? normalizePhone(`+${phone.replace(/^\+/, "")}`);
    if (!e164) return [];
    const spellings = [...new Set([e164, e164.slice(1), splitPhone(e164).national])];
    const rows = await orderRepository.paidForBuyerMobile(orgId, spellings, take);
    return rows.map((row) => ({ id: row.id, code: row.code, placedAt: row.createdAt.toISOString(), status: row.status as OrderStatus }));
  },
};
