import { TEMPLATE_LANGUAGE } from "@server/campaigns/campaigns.types";
import { appUrl } from "@server/shared/app-url";
import { ROUTES } from "@server/shared/routes";
import { formatPaise } from "./formatters";
import type { MarketingMessage, MarketingRender } from "./marketing-messages";
import { MARKETING_KIND, MARKETING_SKIP, type EventFacts, type MarketingKind } from "./notification.types";
import { NOTIFICATIONS_COPY } from "./notifications-copy";
import { esc } from "./templates/layout";

const COPY = NOTIFICATIONS_COPY.alerts;

/** The approved templates each alert is sent in; one not yet approved falls to email (hub-marketing D1). */
export const ALERT_TEMPLATE = {
  [MARKETING_KIND.PRICE_DROPPED]: "bb_alert_price_drop",
  [MARKETING_KIND.BACK_IN_STOCK]: "bb_alert_back_in_stock",
  [MARKETING_KIND.CART_LEFT]: "bb_alert_cart_left",
  [MARKETING_KIND.AUCTION_OUTBID]: "bb_alert_outbid",
  [MARKETING_KIND.AUCTION_ENDING_SOON]: "bb_alert_ending_soon",
} as const satisfies Record<MarketingKind, string>;

const rupees = (paise: number) => formatPaise(paise).replace(/^₹/, "");
const str = (facts: EventFacts, key: string) => String(facts[key] ?? "");

function message(kind: MarketingKind, text: string, subject: string, button: string, path: string, values: Record<string, string>): MarketingMessage {
  const link = `${appUrl()}${path}`;
  return {
    whatsApp: { template: { name: ALERT_TEMPLATE[kind], language: TEMPLATE_LANGUAGE.EN }, values: { ...values, link } },
    email: { subject, html: `<p>${esc(text)}</p><p><a href="${esc(link)}">${esc(button)}</a></p>` },
  };
}

// Fact reads load on send: the domains they live in reach the hub, so a static import would be a load-order cycle.
async function product(productId: string) {
  const { productService } = await import("@server/catalog/product.service");
  return (await productService.alertFacts([productId]))[0] ?? null;
}
async function auction(eventId: string) {
  const { biddingService } = await import("@server/bidding/bidding.service");
  const facts = await biddingService.alertFacts(eventId);
  return facts && { ...facts, product: await product(facts.productId) };
}

/** Each alert re-checks its fact at send and says what is true now (demand-alerts R7, D3, Q7). */
export const demandAlertRenders: Record<MarketingKind, MarketingRender> = {
  async [MARKETING_KIND.PRICE_DROPPED]({ facts }) {
    const p = await product(str(facts, "productId"));
    if (!p) return { skip: MARKETING_SKIP.SOLD_OUT };
    const { promotionService } = await import("@server/promotions/promotion.service");
    const now = (await promotionService.effectivePrices([p])).get(p.id) ?? p.price;
    const was = Number(str(facts, "fromPaise"));
    if (now >= was) return { skip: MARKETING_SKIP.PRICE_ROSE_BACK };
    return message(MARKETING_KIND.PRICE_DROPPED, COPY.priceDrop(p.name, rupees(now), rupees(was)), COPY.priceDropSubject(p.name), COPY.buyNow, ROUTES.product(p.slug), {
      name: p.name, price: rupees(now), was: rupees(was),
    });
  },

  async [MARKETING_KIND.BACK_IN_STOCK]({ facts }) {
    const p = await product(str(facts, "productId"));
    if (!p || p.onHand <= 0) return { skip: MARKETING_SKIP.SOLD_OUT };
    return message(MARKETING_KIND.BACK_IN_STOCK, COPY.backInStock(p.name), COPY.backInStockSubject(p.name), COPY.buyNow, ROUTES.product(p.slug), { name: p.name });
  },

  async [MARKETING_KIND.CART_LEFT]({ orgId, facts }) {
    const { cartService } = await import("@server/cart/cart.service");
    const cart = await cartService.leftFacts(str(facts, "cartId"));
    // Ordering drops what it bought, so a cart holding nothing of this shop's was ordered (or emptied).
    const units = cart?.unitsByOrg[orgId] ?? 0;
    if (units === 0) return { skip: MARKETING_SKIP.ORDERED };
    return message(MARKETING_KIND.CART_LEFT, COPY.cartLeft(units), COPY.cartLeftSubject, COPY.finishOrder, ROUTES.cart, { count: String(units) });
  },

  async [MARKETING_KIND.AUCTION_OUTBID]({ facts }) {
    const a = await auction(str(facts, "eventId"));
    if (!a?.live || !a.product) return { skip: MARKETING_SKIP.AUCTION_CLOSED };
    const bid = rupees(a.highestBidPaise ?? 0);
    return message(MARKETING_KIND.AUCTION_OUTBID, COPY.outbid(a.product.name, bid), COPY.outbidSubject(a.product.name), COPY.bidNow, ROUTES.bid(a.slug), { name: a.product.name, bid });
  },

  async [MARKETING_KIND.AUCTION_ENDING_SOON]({ facts }) {
    const a = await auction(str(facts, "eventId"));
    if (!a?.live || !a.product) return { skip: MARKETING_SKIP.AUCTION_CLOSED };
    return message(MARKETING_KIND.AUCTION_ENDING_SOON, COPY.endingSoon(a.product.name), COPY.endingSoonSubject(a.product.name), COPY.bidNow, ROUTES.bid(a.slug), { name: a.product.name });
  },
};
