import { z } from "zod";
import { checkoutLinkService } from "@server/cart/checkout-link.service";
import { CHECKOUT_LINE_STATE, CHECKOUT_LINK_SOURCE } from "@server/cart/checkout-link.types";
import { conversationSources } from "@server/channels/conversation-source.service";
import { REPLY_WINDOW } from "@server/channels/conversation-source.types";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { seal } from "@server/shared/seal/seal";
import { inboxSendService } from "./inbox-send.service";
import type { SentReplyDTO } from "./inbox-send.types";
import { INBOX_ORDER_COPY, type OrderCardDTO, type OrderCardLineDTO } from "./inbox-order.types";
import { CONVERSATION_KIND, INBOX_MESSAGE_KIND, MESSAGE_DIRECTION } from "./inbox.types";
import { outboxRepository } from "./message.repository";

/** A cart's sealed body (inbox-intake `carts`): retailer ids and quantities only, never a price (ADR-0002). */
const CART_BODY = z.object({ items: z.array(z.object({ retailerId: z.string(), quantity: z.number().int().positive() })) });

async function cartOf(orgId: string, messageId: string) {
  const row = await outboxRepository.find(orgId, messageId);
  if (!row || row.kind !== INBOX_MESSAGE_KIND.CART || row.direction !== MESSAGE_DIRECTION.IN || row.conversation.kind !== CONVERSATION_KIND.DM) throw new NotFoundError(INBOX_ORDER_COPY.notACart);
  const opened = row.bodySealed ? await seal.open({ orgId, table: "Message", rowId: row.id }, row.bodySealed).catch(() => null) : null;
  let items: Array<{ retailerId: string; quantity: number }> = [];
  try {
    items = CART_BODY.parse(JSON.parse(opened ?? "")).items;
  } catch {
    // A body that will not open or read is a cart of nothing: the card says nothing is in stock.
  }
  return { row, items };
}

/**
 * The order card (inbox-whatsapp D4, R5): a buyer's cart priced by us today, never by the cart, with
 * what is in stock; computed on every read, stored nowhere.
 */
async function cardOf(orgId: string, messageId: string, now: Date) {
  const { row, items } = await cartOf(orgId, messageId);
  const { platform, connectionId, lastInboundAt } = row.conversation;
  const products = await conversationSources.catalogueProducts(orgId, platform, connectionId, [...new Set(items.map((i) => i.retailerId))]);

  // Two cart lines of one product are one link item: a link names each product once.
  const wanted = new Map<string, number>();
  const unknown: OrderCardLineDTO[] = [];
  for (const item of items) {
    const productId = products.get(item.retailerId);
    if (productId) wanted.set(productId, (wanted.get(productId) ?? 0) + item.quantity);
    else unknown.push({ productId: null, name: null, thumbnail: null, quantity: item.quantity, unitPaise: null, state: CHECKOUT_LINE_STATE.GONE });
  }
  const [preview, sent] = await Promise.all([
    checkoutLinkService.preview(orgId, [...wanted].map(([productId, quantity]) => ({ productId, quantity })), now),
    checkoutLinkService.sentFor(orgId, CHECKOUT_LINK_SOURCE.INBOX_ORDER, [messageId]),
  ]);
  const priced = new Map(preview.map((p) => [p.productId, p]));
  const lines: OrderCardLineDTO[] = [...wanted].map(([productId, quantity]) => {
    const p = priced.get(productId);
    return p
      ? { productId, name: p.productName, thumbnail: p.thumbnail, quantity, unitPaise: p.state === CHECKOUT_LINE_STATE.GONE ? null : p.unitPaise, state: p.state }
      : { productId, name: null, thumbnail: null, quantity, unitPaise: null, state: CHECKOUT_LINE_STATE.GONE };
  });
  lines.push(...unknown);
  const inStock = lines.filter((l) => l.state === CHECKOUT_LINE_STATE.IN_STOCK);
  const window = conversationSources.window(platform, { kind: "DM", lastInboundAt, now });
  const dto: OrderCardDTO = {
    messageId,
    lines,
    totalPaise: inStock.reduce((sum, l) => sum + (l.unitPaise ?? 0) * l.quantity, 0),
    inStock: inStock.length,
    windowOpen: window?.state === REPLY_WINDOW.OPEN,
    linkSentAt: sent[0]?.sentAt.toISOString() ?? null,
    order: sent[0]?.order ?? null,
  };
  return { row, card: dto };
}

export const inboxOrders = {
  async card(orgId: string, messageId: string, now: Date = new Date()): Promise<OrderCardDTO> {
    return (await cardOf(orgId, messageId, now)).card;
  },

  /**
   * Send checkout link (D4): a link of the in-stock items only, made by cart, sent as the member's own held
   * reply (inbox-core D6), so Undo and Try again work as for any reply. Free replies only: outside them a
   * plain link cannot go (R3).
   */
  async sendLink(orgId: string, memberId: string, messageId: string, clientId: string): Promise<SentReplyDTO> {
    const now = new Date();
    const { row, card: current } = await cardOf(orgId, messageId, now);
    if (!current.windowOpen) throw new ConflictError(INBOX_ORDER_COPY.windowShut);
    const items = current.lines.flatMap((l) => (l.state === CHECKOUT_LINE_STATE.IN_STOCK && l.productId ? [{ productId: l.productId, quantity: l.quantity }] : []));
    if (items.length === 0) throw new DomainError(INBOX_ORDER_COPY.nothingInStock);
    const link = await checkoutLinkService.create({ orgId, items, source: CHECKOUT_LINK_SOURCE.INBOX_ORDER, sourceRef: messageId }, now);
    return await inboxSendService.send(orgId, memberId, row.conversationId, { clientId, text: INBOX_ORDER_COPY.linkMessage(items.length, link.url) });
  },
};
