import type { ChatSummary } from "./ChatScreen";

/** The part of the product page's read the chat frame shows beside its messages. */
export function chatSummary(product: { name: string; thumbnail: string; price: number; archivedAt?: Date | null }): ChatSummary {
  return { name: product.name, thumbnail: product.thumbnail || null, price: product.price > 0 ? product.price : null, archived: Boolean(product.archivedAt) };
}
