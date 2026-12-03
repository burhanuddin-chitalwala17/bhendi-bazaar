import { loadBiddingLockContext, biddingLockFor } from "@server/bidding/bidding-lock";
import { CHECKOUT_LINK_SOURCE } from "@server/cart/checkout-link.types";
import { checkoutLinkService } from "@server/cart/checkout-link.service";
import { productService, type AnswerProductFacts } from "@server/catalog/product.service";
import { inboxContext } from "@server/inbox/inbox-context.service";
import { PRODUCT_CONTEXT_MAX, PRODUCT_CONTEXT_SOURCE, type ProductContextSource } from "@server/inbox/inbox.types";
import { loadPriceContext, resolveProductPrice } from "@server/promotions/price-context";
import { postService } from "@server/social/post.service";
import { appUrl } from "@server/shared/app-url";
import { DomainError } from "@server/shared/domain-error";
import { ROUTES } from "@server/shared/routes";
import { MESSAGE_KIND, type FactOf } from "@server/shared/social-events/facts";
import { PRODUCT_STATE } from "./auto-replies.types";
import { productCard, productSlugsIn } from "./product-answers";

/** Product answers (social-selling/product-answers D1, D3): what a message is about, and the card read live at send time. */

type Inbound = FactOf<"inbound-message">;
export interface ProductReference {
  productIds: string[];
  source: ProductContextSource;
}

const POST_KINDS: Partial<Record<string, ProductContextSource>> = {
  [MESSAGE_KIND.STORY_REPLY]: PRODUCT_CONTEXT_SOURCE.STORY_REPLY,
  [MESSAGE_KIND.SHARE]: PRODUCT_CONTEXT_SOURCE.SHARED_POST,
};

/** Only this shop's products that are still listed; a reference to nothing sold is no reference. */
async function live(orgId: string, ids: readonly string[]): Promise<string[]> {
  // The chat keeps at most what a checkout link holds; only "exactly one" is ever answered.
  return (await productService.forMessage(orgId, ids)).filter((p) => !p.archived).map((p) => p.id).slice(0, PRODUCT_CONTEXT_MAX);
}

/** A link refused (held by an auction, the shop closed for sale) leaves the product's page, which says why. */
async function buyUrl(orgId: string, productId: string, pickSize: boolean, sourceRef: string): Promise<string | null> {
  try {
    const link = await checkoutLinkService.create({ orgId, items: [{ productId, quantity: 1, pickSize }], source: CHECKOUT_LINK_SOURCE.AUTOMATIC, sourceRef });
    return link.url;
  } catch (error) {
    if (error instanceof DomainError) return null;
    throw error;
  }
}

export const productAnswers = {
  /** What the message itself names, in D1's order: a catalogue item, a product link, the story or post it answers. Null when nothing concrete does (Q1). */
  async referenceOf(orgId: string, fact: Pick<Inbound, "productRetailerId" | "text" | "storyRef" | "messageKind">): Promise<ProductReference | null> {
    // The retailer id we give Meta's catalogue is the product's id (whatsapp-catalogue).
    if (fact.productRetailerId) {
      const ids = await live(orgId, [fact.productRetailerId]);
      if (ids.length) return { productIds: ids, source: PRODUCT_CONTEXT_SOURCE.CATALOGUE_ITEM };
    }
    const slugs = productSlugsIn(fact.text, appUrl());
    if (slugs.length) {
      const bySlug = await productService.idsBySlug(orgId, slugs);
      const ids = await live(orgId, slugs.flatMap((slug) => bySlug.get(slug) ?? []));
      if (ids.length) return { productIds: ids, source: PRODUCT_CONTEXT_SOURCE.PRODUCT_LINK };
    }
    const source = POST_KINDS[fact.messageKind];
    if (source && fact.storyRef) {
      const post = await postService.byPlatformPost(orgId, fact.storyRef);
      const ids = post ? await live(orgId, post.productIds) : [];
      if (ids.length) return { productIds: ids, source };
    }
    return null;
  },

  /** A comment DM's products still sold (D1), as every other reference is read. */
  async liveProducts(orgId: string, ids: readonly string[]): Promise<string[]> {
    return await live(orgId, ids);
  },

  /** Remembers what the chat is about, last one wins (D1). */
  async remember(orgId: string, conversationId: string, reference: ProductReference, now = new Date()): Promise<void> {
    await inboxContext.setProductContext(orgId, conversationId, reference, now);
  },

  /**
   * The card (D3, R3, R4): the page's price with its offer (ADR-0018), stock or an auction's hold (ADR-0023), the family's
   * sizes in stock, and links. Null when the product is no longer sold, so the chat goes to a person (R6).
   */
  async answer(orgId: string, productId: string, sourceRef: string): Promise<string | null> {
    const [[product], prices, locks] = await Promise.all([productService.forAnswer(orgId, [productId]), loadPriceContext(), loadBiddingLockContext()]);
    if (!product?.onSale) return null;
    const auction = biddingLockFor(locks, product.id);
    const pageUrl = `${appUrl()}${ROUTES.product(product.slug)}`;
    const { pricePaise, offerPricePaise } = resolveProductPrice(product, prices);
    const card = { name: product.name, listPaise: pricePaise, pricePaise: Math.min(pricePaise, offerPricePaise), pageUrl };
    if (auction) return productCard({ ...card, state: PRODUCT_STATE.AUCTION, inStock: [], buyUrl: null, auctionUrl: `${appUrl()}${ROUTES.bid(auction)}` });

    // A family of one is not a choice of sizes (checkout-links D6).
    const family = product.members.length > 1;
    const buyable = (p: AnswerProductFacts) => p.onSale && p.onHand > 0 && !biddingLockFor(locks, p.id);
    const sizes = family ? product.members.filter(buyable).map((m) => m.label ?? m.name) : [];
    const inStock = family ? sizes.length > 0 : buyable(product);
    const url = inStock ? await buyUrl(orgId, product.id, family, sourceRef) : null;
    return productCard({ ...card, state: inStock ? PRODUCT_STATE.IN_STOCK : PRODUCT_STATE.OUT_OF_STOCK, inStock: sizes, buyUrl: url, auctionUrl: null });
  },
};
