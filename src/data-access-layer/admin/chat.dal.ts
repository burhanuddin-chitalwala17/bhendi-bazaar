// DATA ACCESS LAYER FOR A SHOP'S PRODUCT CHAT, as the Bhendi-Bazaar.Com team reads it (listing-chat D10, R14)

import { adminCategoriesDAL } from "@/data-access-layer/admin/categories.dal";
import { orgsDAL } from "@/data-access-layer/admin/orgs.dal";
import { orgAddressService } from "@server/catalog/org.address.service";
import { productTeamService } from "@server/catalog/product-team.service";
import { chatService } from "@server/listing/chat/chat.service";
import type { ChatDTO } from "@server/listing/chat/chat.types";
import { NotFoundError } from "@server/shared/domain-error";

export const adminChatDAL = {
  /** The caller has already checked the platform role; the chat is the product's own shop's. */
  async open(productId: string, adminId: string): Promise<{ orgId: string; chat: ChatDTO } | null> {
    try {
      const orgId = await productTeamService.shopOf(productId);
      return { orgId, chat: await chatService.open(orgId, productId, { userId: adminId, team: true }) };
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  },
};

/** What the chat's cards pick from, read by the page so the screen holds no read of its own: the categories and the shop's code. */
export async function chatCardInputs(orgId: string): Promise<{
  categories: Array<{ id: string; name: string; parentId: string | null }>;
  orgCode: string | null;
  /** The shop's pickup locations, for the numbers card's "In stock at {location}". */
  locations: Array<{ id: string; name: string; isActive: boolean }>;
}> {
  const [list, org, locations] = await Promise.all([adminCategoriesDAL.getCategories(), orgsDAL.getOrgSummary(orgId), orgAddressService.listLocations(orgId)]);
  return {
    categories: list.categories.map((c) => ({ id: c.id, name: c.name, parentId: c.parentId })),
    orgCode: org?.code ?? null,
    locations: locations.map((l) => ({ id: l.id, name: l.name, isActive: l.isActive })),
  };
}
