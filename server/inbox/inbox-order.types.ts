/** A buyer's cart in a thread, as the shop's order card shows it (inbox-whatsapp D4, ux.md "Order card"). */
import type { CheckoutLineState } from "@server/cart/checkout-link.types";

export interface OrderCardLineDTO {
  /** Null when the item maps to none of our products. */
  productId: string | null;
  name: string | null;
  thumbnail: string | null;
  quantity: number;
  /** Our price today for one (ADR-0002); null for an item we no longer sell. */
  unitPaise: number | null;
  /** Cart's `CHECKOUT_LINE_STATE`; an item that maps to none of ours is `gone`. */
  state: CheckoutLineState;
}

export interface OrderCardDTO {
  messageId: string;
  lines: OrderCardLineDTO[];
  /** What a link would charge now: the in-stock lines at today's prices. */
  totalPaise: number;
  inStock: number;
  /** Free replies are open, so a link can go as a plain message; closed, only a template. */
  windowOpen: boolean;
  /** When the newest link for this cart went, ISO; null before any. */
  linkSentAt: string | null;
  /** The order a link for this cart became. */
  order: { id: string; code: string } | null;
}

export const INBOX_ORDER_COPY = {
  notACart: "This message isn't a cart.",
  nothingInStock: "Nothing in this cart is in stock now.",
  windowShut: "Free replies ended. Send the link inside a template.",
  /** The shop's message to the buyer (ux.md journey 2); the link follows on its own line. */
  linkMessage: (n: number, url: string) => `Here's your checkout link for ${n} ${n === 1 ? "item" : "items"}\n${url}`,
} as const;
