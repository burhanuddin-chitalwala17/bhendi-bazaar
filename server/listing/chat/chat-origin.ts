import { ORIGIN, type Origin } from "../listing-facts";

/**
 * What a read (`CHAT_READ`, built in unit 3) must hold for the server to call an answer the assistant's (listing-chat D3, Q18):
 * an `ANSWER` intent naming the fact and the permitted answers it read, or a `NUMBERS` intent whose set count is the pack.
 * Unit 3's reply parser produces exactly this shape; nothing here trusts the device's word for it.
 */
export interface ChatReadReply {
  intent?: unknown;
  fact?: unknown;
  answers?: unknown;
  perSet?: { count?: unknown } | null;
}

/** The key under which a read is stored on the writing ledger: one per product and device-made ask (D4). */
export const readKey = (productId: string, askId: string) => `chat:${productId}:${askId}`;

const asReply = (reply: unknown): ChatReadReply | null => (reply && typeof reply === "object" ? (reply as ChatReadReply) : null);

/** Whether a stored read holds this answer for this fact, as a tapped confirmation of what the model read. */
export function readHoldsAnswer(reply: unknown, fact: string, value: string | number | boolean): boolean {
  const r = asReply(reply);
  if (!r || r.intent !== "ANSWER" || r.fact !== fact || !Array.isArray(r.answers)) return false;
  return r.answers.some((held) => held === value);
}

/** Whether a stored read said "for a set of {count}", which is what makes the pack fact the assistant's. */
export function readHoldsPack(reply: unknown, count: number): boolean {
  const r = asReply(reply);
  return !!r && r.intent === "NUMBERS" && r.perSet?.count === count;
}

/** `ASSISTANT` when the cited read holds the answer, otherwise the shop's own (a tap). `COPY` is decided by the copy, never here. */
export const originOf = (held: boolean): Origin => (held ? ORIGIN.ASSISTANT : ORIGIN.PRODUCT);
