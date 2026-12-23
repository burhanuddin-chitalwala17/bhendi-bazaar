// DATA ACCESS LAYER FOR A PRODUCT'S CHAT, as the shop reads it (listing-chat D10)

import { chatCardInputs } from "@/data-access-layer/admin/chat.dal";
import { chatService } from "@server/listing/chat/chat.service";
import type { ChatDTO } from "@server/listing/chat/chat.types";
import { NotFoundError } from "@server/shared/domain-error";

/** The chat's latest 30 messages and the product's state, for the page's first paint. Null: no such product for this shop. */
export const orgChatDAL = {
  async open(orgId: string, productId: string, userId: string): Promise<ChatDTO | null> {
    try {
      return await chatService.open(orgId, productId, { userId, team: false });
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  },
};

export { chatCardInputs };
