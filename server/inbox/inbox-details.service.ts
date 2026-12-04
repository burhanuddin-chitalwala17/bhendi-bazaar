import { audienceService } from "@server/audience/audience.service";
import { productService } from "@server/catalog/product.service";
import { conversationSources } from "@server/channels/conversation-source.service";
import { CONVERSATION_ACTION } from "@server/channels/conversation-source.types";
import { shopBuyersService } from "@server/checkout/shop-buyers.service";
import { NotFoundError } from "@server/shared/domain-error";
import { conversationRepository } from "./conversation.repository";
import { chatPerson, CONVERSATION_KIND, productContext } from "./inbox.types";
import type { ConversationDetailsDTO } from "./inbox-view.types";

/** The thread's details panel beyond the person (inbox-core ux "Details panel"; Q28, Q30): reads of catalog, checkout and audience. */
export const inboxDetails = {
  /**
   * The details panel's products, orders and offers state (Q28, Q30): the chat's product context read through
   * catalog, the buyer's recent paid orders from checkout by the number they wrote from (none without one), and
   * audience's answer on a thread that can send a template, the only place marketing consent decides anything.
   */
  async of(orgId: string, conversationId: string): Promise<ConversationDetailsDTO> {
    const row = await conversationRepository.detailsOf(orgId, conversationId);
    if (!row) throw new NotFoundError("This conversation was not found");
    const context = productContext.safeParse(row.productContext);
    const templated = row.kind === CONVERSATION_KIND.DM && conversationSources.actions(row.platform, CONVERSATION_KIND.DM).includes(CONVERSATION_ACTION.SEND_TEMPLATE);
    const [products, orders, consent] = await Promise.all([
      context.success ? productService.forMessage(orgId, context.data.productIds) : Promise.resolve([]),
      row.personPhone ? shopBuyersService.recentOrders(orgId, row.personPhone) : Promise.resolve([]),
      templated ? audienceService.whatsAppConsentForChat(orgId, chatPerson(row)) : Promise.resolve(null),
    ]);
    return { products: products.map(({ id, name, archived }) => ({ id, name, archived })), orders, consent };
  },
};
