// DATA ACCESS LAYER FOR A SHOP'S PRODUCT CHAT, as the Bhendi-Bazaar.Com team reads it (listing-chat D10, R14)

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
