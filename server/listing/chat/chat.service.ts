import { productService } from "@server/catalog/product.service";
import { profileService } from "@server/identity/profile.service";
import { NotFoundError } from "@server/shared/domain-error";

import { assistService } from "../assist/assist.service";
import { listingQuestionsService } from "../listing-questions.service";
import { productMeasureService } from "../product-measure.service";
import { chatRepository, type ChatRow, type MessageRow } from "./chat.repository";
import {
  CHAT_AUTHOR, CHAT_LANGUAGE, CHAT_MESSAGE_KIND, CHAT_PAGE_SIZE, CHAT_SENTENCE, CHAT_TEXT_MAX,
  type ChatDTO, type ChatMessageDTO, type ChatPageDTO, type ChatReadingDTO, type ChatSentence, type ChatSwitchTo, type RecordMessageInput,
} from "./chat.types";

/** Who is reading the chat: their own lines are theirs, another member's carry a name (R14). */
export interface ChatViewer {
  userId: string;
  /** A platform admin reading a shop's chat through the admin twin. */
  team: boolean;
}

async function toMessages(rows: readonly MessageRow[], viewer: ChatViewer): Promise<ChatMessageDTO[]> {
  const others = [...new Set(rows.flatMap((r) => (r.authorKind === CHAT_AUTHOR.SHOP && r.authorId && r.authorId !== viewer.userId ? [r.authorId] : [])))];
  const names = await profileService.namesByIds(others);
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    author: { kind: r.authorKind, name: r.authorId ? (names.get(r.authorId) ?? null) : null, mine: r.authorId !== null && r.authorId === viewer.userId },
    kind: r.kind,
    text: r.text,
    sentence: (r.sentence as ChatSentence | null) ?? null,
    facts: r.facts,
    setKind: r.setKind,
  }));
}

/** A page from the newest-first rows the repository returns: one extra row says there are earlier ones. */
async function pageOf(newestFirst: readonly MessageRow[], viewer: ChatViewer): Promise<ChatPageDTO> {
  const hasMore = newestFirst.length > CHAT_PAGE_SIZE;
  const shown = newestFirst.slice(0, CHAT_PAGE_SIZE).reverse();
  return { messages: await toMessages(shown, viewer), hasMore };
}

/** Whether a typed message can be read now (R13, Q11), from the shop's switch and the money limits; no model is called. */
async function reading(orgId: string): Promise<ChatReadingDTO> {
  const { standing } = await assistService.usage(orgId);
  return { available: standing === null, refusal: standing?.reason ?? null, until: standing?.until ?? null };
}

/** A chat for a product this shop owns, made if it has none; the opening sentence is written by whichever call made it. */
async function ensure(orgId: string, productId: string, opening: ChatSentence): Promise<ChatRow> {
  const found = await chatRepository.byProduct(productId, orgId);
  if (found) return found;
  // The chat is the shop's: a product of another shop reads as missing, and no row is made for it.
  if ((await productService.ownerOf(productId)) !== orgId) throw new NotFoundError("Product not found");
  const { chat, created } = await chatRepository.ensure(productId, orgId);
  if (created) await recordMessage({ productId, authorKind: CHAT_AUTHOR.CHAT, kind: CHAT_MESSAGE_KIND.CHAT_SENTENCE, sentence: opening });
  return chat;
}

/**
 * Written after a command commits, in its own statement, and never failing it (D1): a failure is logged, and a set that
 * saved still shows from the product. A no-op when the product has no chat, and for a `setId` already stored.
 */
async function recordMessage(input: RecordMessageInput): Promise<string | null> {
  try {
    if (input.text !== undefined && input.text.length > CHAT_TEXT_MAX) throw new Error("A chat message is at most 2,000 characters");
    const chat = await chatRepository.byProduct(input.productId);
    if (!chat) return null;
    const { authorKind, authorId, kind, text, sentence, facts, setKind, setId } = input;
    return await chatRepository.addMessage({ chatId: chat.id, authorKind, authorId: authorId ?? null, kind, text, sentence, facts, setKind, setId });
  } catch (error) {
    console.error("[chat] message not recorded", { productId: input.productId, kind: input.kind, error });
    return null;
  }
}

/**
 * Listing's conversation about one product (listing-chat D1): what was asked and which facts a saved set changed, never a
 * value the product does not hold. Every read is scoped by the org; another shop's product is a 404.
 */
export const chatService = {
  /**
   * The chat as it opens (D12): its latest 30 messages, the product's state, the questions the chat walks and whether a typed
   * message can be read. The chat is made here on first opening an existing product (R11).
   */
  async open(orgId: string, productId: string, viewer: ChatViewer): Promise<ChatDTO> {
    const chat = await ensure(orgId, productId, CHAT_SENTENCE.OPENED_EXISTING);
    const [summaries, rows, read] = await Promise.all([productService.batchSummaries(orgId, [productId]), chatRepository.latest(chat.id), reading(orgId)]);
    const product = summaries.get(productId);
    if (!product) throw new NotFoundError("Product not found");
    const walk = await listingQuestionsService.forChat(orgId, productId, product.missing);
    const page = await pageOf(rows, viewer);
    return {
      chatId: chat.id,
      // English while reading is paused or the feature is off (D8, Q15).
      language: read.available ? chat.language : CHAT_LANGUAGE.EN,
      product: { id: product.id, name: product.name, version: product.version, onSale: product.onSale, missing: product.missing },
      messages: page.messages,
      hasMore: page.hasMore,
      questions: walk.questions,
      noType: walk.noType,
      ready: !product.onSale && product.missing.length === 0,
      reading: read,
    };
  },

  /** Earlier messages (`before`) or new ones since (`after`), by the id of one the device holds. */
  async page(orgId: string, productId: string, beside: { before: string } | { after: string }, viewer: ChatViewer): Promise<ChatPageDTO> {
    const chat = await chatRepository.byProduct(productId, orgId);
    if (!chat) throw new NotFoundError("Product not found");
    const before = "before" in beside;
    const rows = await chatRepository.beside(chat.id, before ? beside.before : beside.after, before ? "before" : "after");
    if (!rows) throw new NotFoundError("Message not found");
    if (before) return await pageOf(rows, viewer);
    // `after` comes oldest first already.
    return { messages: await toMessages(rows.slice(0, CHAT_PAGE_SIZE), viewer), hasMore: rows.length > CHAT_PAGE_SIZE };
  },

  /** The chat's upsert, for the command that makes a draft and the chat's first opening (D1). Two calls make one chat. */
  ensure: (orgId: string, productId: string) => ensure(orgId, productId, CHAT_SENTENCE.OPENED_NEW),

  recordMessage,

  /** The seller moved between the chat and the form, at this question (R17, D11). Counted in the measure, never failing the move. */
  async switched(orgId: string, productId: string, to: ChatSwitchTo, question: string | null): Promise<void> {
    if ((await productService.ownerOf(productId)) !== orgId) throw new NotFoundError("Product not found");
    await productMeasureService.switched(productId, orgId, to, question);
  },
};
