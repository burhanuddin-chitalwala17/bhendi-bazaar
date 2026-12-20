import { chatRepository } from "./chat.repository";
import { CHAT_AUTHOR, CHAT_MESSAGE_KIND, CHAT_TEXT_MAX, type RecordMessageInput } from "./chat.types";

/**
 * The one way a command writes a chat message after it commits (listing-chat D1). Apart from `chat.service`, which reads
 * catalog, so that catalog's own commands can call it without a cycle.
 */
export const chatRecordService = {
  /**
   * Written after a command commits, in its own statement, and never failing it: a failure is logged, and a set that saved
   * still shows from the product. A no-op when the product has no chat, and for a `setId` already stored.
   */
  async recordMessage(input: RecordMessageInput): Promise<string | null> {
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
  },

  /** Put on sale says so after it commits, naming the suggestion marks left unchecked (D9). */
  async putOnSale(productId: string, editor: { userId: string; team: boolean }, marksLeft: readonly string[]): Promise<void> {
    await this.recordMessage({ productId, authorKind: editor.team ? CHAT_AUTHOR.TEAM : CHAT_AUTHOR.SHOP, authorId: editor.userId, kind: CHAT_MESSAGE_KIND.PUT_ON_SALE, facts: marksLeft });
  },
};
