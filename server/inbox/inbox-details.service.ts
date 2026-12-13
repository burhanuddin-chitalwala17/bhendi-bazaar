import { audienceService } from "@server/audience/audience.service";
import { productService } from "@server/catalog/product.service";
import { conversationSources } from "@server/channels/conversation-source.service";
import { CONVERSATION_ACTION } from "@server/channels/conversation-source.types";
import { checkoutLinkService } from "@server/cart/checkout-link.service";
import { CHECKOUT_LINK_SOURCE } from "@server/cart/checkout-link.types";
import { shopBuyersService } from "@server/checkout/shop-buyers.service";
import { NotFoundError } from "@server/shared/domain-error";
import { conversationRepository } from "./conversation.repository";
import { messageRepository } from "./message.repository";
import { automaticKey, chatPerson, CONVERSATION_KIND, productContext } from "./inbox.types";
import type { ConversationDetailsDTO } from "./inbox-view.types";

/** The orders the checkout links sent in this thread became (Q31): an order card's link is made for its cart, an automatic reply's for its key. */
async function linkOrders(orgId: string, conversationId: string): Promise<string[]> {
  const { cartIds, automaticKeys } = await messageRepository.linkSourcesIn(orgId, conversationId, automaticKey(orgId, ""));
  return await checkoutLinkService.ordersFrom(orgId, [
    { source: CHECKOUT_LINK_SOURCE.INBOX_ORDER, sourceRefs: cartIds },
    { source: CHECKOUT_LINK_SOURCE.AUTOMATIC, sourceRefs: automaticKeys },
  ]);
}

/** The thread's details panel beyond the person (inbox-core ux "Details panel"; Q28, Q30, Q31): reads of catalog, cart, checkout and audience. */
export const inboxDetails = {
  /**
   * The details panel's products, orders and offers state (Q28, Q30): the chat's product context read through
   * catalog, the buyer's recent paid orders from checkout by the number they wrote from and by the links sent here, and
   * audience's answer on a thread that can send a template, the only place marketing consent decides anything.
   */
  async of(orgId: string, conversationId: string): Promise<ConversationDetailsDTO> {
    const row = await conversationRepository.detailsOf(orgId, conversationId);
    if (!row) throw new NotFoundError("This conversation was not found");
    const context = productContext.safeParse(row.productContext);
    const templated = row.kind === CONVERSATION_KIND.DM && conversationSources.actions(row.platform, CONVERSATION_KIND.DM).includes(CONVERSATION_ACTION.SEND_TEMPLATE);
    const [products, orders, consent] = await Promise.all([
      context.success ? productService.forMessage(orgId, context.data.productIds) : Promise.resolve([]),
      linkOrders(orgId, conversationId).then((linkOrderIds) => shopBuyersService.recentOrders(orgId, { phone: row.personPhone, linkOrderIds })),
      templated ? audienceService.whatsAppConsentForChat(orgId, chatPerson(row)) : Promise.resolve(null),
    ]);
    return { products: products.map(({ id, name, archived }) => ({ id, name, archived })), orders, consent };
  },
};
