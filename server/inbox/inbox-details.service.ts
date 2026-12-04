import { productService } from "@server/catalog/product.service";
import { shopBuyersService } from "@server/checkout/shop-buyers.service";
import { NotFoundError } from "@server/shared/domain-error";
import { conversationRepository } from "./conversation.repository";
import { productContext } from "./inbox.types";
import type { ConversationDetailsDTO } from "./inbox-view.types";

/** The thread's details panel beyond the person (inbox-core ux "Details panel"; Q28): reads of catalog and checkout. */
export const inboxDetails = {
  /**
   * The details panel's products and orders (Q28): the chat's product context read through catalog, and
   * the buyer's recent paid orders from checkout by the number they wrote from. A chat with no number has none.
   */
  async of(orgId: string, conversationId: string): Promise<ConversationDetailsDTO> {
    const row = await conversationRepository.detailsOf(orgId, conversationId);
    if (!row) throw new NotFoundError("This conversation was not found");
    const context = productContext.safeParse(row.productContext);
    const [products, orders] = await Promise.all([
      context.success ? productService.forMessage(orgId, context.data.productIds) : Promise.resolve([]),
      row.personPhone ? shopBuyersService.recentOrders(orgId, row.personPhone) : Promise.resolve([]),
    ]);
    return { products: products.map(({ id, name, archived }) => ({ id, name, archived })), orders };
  },
};
