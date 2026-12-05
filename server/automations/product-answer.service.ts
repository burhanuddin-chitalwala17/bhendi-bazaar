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
import { audienceService } from "@server/audience/audience.service";
import { indiaToday } from "@server/shared/india-time";
import type { AutoButton } from "./auto-reply-answers";
import { autoAnswerRepository } from "./auto-answer.repository";
import {
  AUTO_ANSWER_KIND,
  AUTO_ANSWER_OUTCOME,
  backInStockButton,
  PRODUCT_STATE,
  productButton,
  WHICH_ONE_MAX,
  WHICH_ONE_RECENT_POSTS,
  type AutoAnswerOutcome,
  type ProductEnquiryCounts,
} from "./auto-replies.types";
import { AUTOMATIONS_COPY as COPY } from "./automations-copy";
import { buttonTitle, productCard, productSlugsIn, rankWhichOne } from "./product-answers";

/** A day's chats needing the shop, at most; more than a page means the Needs you filter is the better view. */
const NEEDING_YOU_MAX = 100;

/** Product answers (social-selling/product-answers D1, D3–D6): what a message is about, the card read live at send time, which-one, back-in-stock and the day's counts. */

type Inbound = FactOf<"inbound-message">;
export interface ProductReply {
  text: string;
  buttons: AutoButton[];
}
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
  async answer(orgId: string, productId: string, sourceRef: string): Promise<ProductReply | null> {
    const [[product], prices, locks] = await Promise.all([productService.forAnswer(orgId, [productId]), loadPriceContext(), loadBiddingLockContext()]);
    if (!product?.onSale) return null;
    const auction = biddingLockFor(locks, product.id);
    const pageUrl = `${appUrl()}${ROUTES.product(product.slug)}`;
    const { pricePaise, offerPricePaise } = resolveProductPrice(product, prices);
    const card = { name: product.name, listPaise: pricePaise, pricePaise: Math.min(pricePaise, offerPricePaise), pageUrl };
    if (auction) return { text: productCard({ ...card, state: PRODUCT_STATE.AUCTION, inStock: [], buyUrl: null, auctionUrl: `${appUrl()}${ROUTES.bid(auction)}` }), buttons: [] };

    // A family of one is not a choice of sizes (checkout-links D6).
    const family = product.members.length > 1;
    const buyable = (p: AnswerProductFacts) => p.onSale && p.onHand > 0 && !biddingLockFor(locks, p.id);
    const sizes = family ? product.members.filter(buyable).map((m) => m.label ?? m.name) : [];
    const inStock = family ? sizes.length > 0 : buyable(product);
    const url = inStock ? await buyUrl(orgId, product.id, family, sourceRef) : null;
    const text = productCard({ ...card, state: inStock ? PRODUCT_STATE.IN_STOCK : PRODUCT_STATE.OUT_OF_STOCK, inStock: sizes, buyUrl: url, auctionUrl: null });
    // Out of stock offers to tell the buyer when it is back (D5, Q3).
    return { text, buttons: inStock ? [] : [{ payload: backInStockButton(product.id), title: COPY.tellMeWhenBack }] };
  },

  /**
   * Which-one's products (D4, Q5): the several in view, else the shop's recently posted ones ranked by the words used.
   * Only ones still sold; empty when there is nothing to offer.
   */
  async whichOne(orgId: string, text: string | null, inView: readonly string[]): Promise<string[]> {
    if (inView.length > 1) return (await live(orgId, inView)).slice(0, WHICH_ONE_MAX);
    const recent = await live(orgId, await postService.recentProductIds(orgId, WHICH_ONE_RECENT_POSTS));
    return rankWhichOne(text, await productService.forMessage(orgId, recent));
  },

  /** Which-one's message: the question and a button per product, named as the shop names it. */
  async whichOneReply(orgId: string, productIds: readonly string[]): Promise<ProductReply | null> {
    const products = (await productService.forMessage(orgId, productIds)).filter((p) => !p.archived);
    if (products.length === 0) return null;
    return { text: COPY.whichOne, buttons: products.map((p) => ({ payload: productButton(p.id), title: buttonTitle(p.name) })) };
  },

  /**
   * "Tell me when it's back" tapped (D5): kept in audience when the product is the shop's and still listed. The id came
   * back on a button, so it is checked here. Answers whether there was anything to keep.
   */
  async requestBackInStock(orgId: string, fact: Pick<Inbound, "platform" | "personKey" | "messageId" | "occurredAt">, productId: string): Promise<boolean> {
    if ((await live(orgId, [productId])).length === 0) return false;
    await audienceService.recordBackInStockRequest({ orgId, productId, platform: fact.platform, personKey: fact.personKey, evidence: { messageId: fact.messageId, at: fact.occurredAt } });
    return true;
  },

  /** One product enquiry and what was done with it (D6), on the India day it came. */
  async count(orgId: string, conversationId: string, messageId: string, outcome: AutoAnswerOutcome, now = new Date()): Promise<void> {
    await autoAnswerRepository.record({ orgId, day: indiaToday(now), kind: AUTO_ANSWER_KIND.PRODUCT, conversationId, messageId, outcome });
  },

  /**
   * A which-one tapped answers the question that offered it (D6, Q8): its open row becomes answered. A tap adds no row,
   * so a second tap, or a replay, counts nothing more.
   */
  async countTap(orgId: string, conversationId: string, now = new Date()): Promise<void> {
    const yesterday = indiaToday(new Date(now.getTime() - 24 * 3_600_000));
    await autoAnswerRepository.answerAsked(orgId, conversationId, AUTO_ANSWER_KIND.PRODUCT, yesterday);
  },

  /** The chats behind one India day's questions still needing the shop (R7, ux.md "3 need you"). */
  async needingYou(orgId: string, day: string, take = NEEDING_YOU_MAX): Promise<string[]> {
    return autoAnswerRepository.notAnsweredOn(orgId, AUTO_ANSWER_KIND.PRODUCT, day, take);
  },

  /** One India day's product enquiries (R7): every one received, those answered automatically, the rest the shop's. */
  async counts(orgId: string, day: string): Promise<ProductEnquiryCounts> {
    const by = await autoAnswerRepository.countsOn(orgId, AUTO_ANSWER_KIND.PRODUCT, day);
    const answered = by.get(AUTO_ANSWER_OUTCOME.ANSWERED) ?? 0;
    const questions = [...by.values()].reduce((a, b) => a + b, 0);
    return { questions, answered, needYou: questions - answered };
  },
};
