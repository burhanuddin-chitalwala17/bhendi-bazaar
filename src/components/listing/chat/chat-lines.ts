import { FACT_DECLARATIONS, type FactKey } from "@server/listing/listing-facts";
import type { ChatQuestion } from "@server/listing/listing-questions.types";
import { CHAT_MESSAGE_KIND, CHAT_SENTENCE, type ChatMessageDTO, type ChatLanguage } from "@server/listing/chat/chat.types";
import { CHAT_COPY, CHAT_FIELD_WORDS, sentenceFor } from "./chat-copy";

/** "fabric", "packed weight": a fact or field key in the shop's words. An open question's own label wins (a type may rename it). */
export function factWords(key: string, questions: readonly ChatQuestion[]): string {
  const asked = questions.find((q) => q.key === key && "label" in q);
  if (asked && "label" in asked) return asked.label.toLowerCase();
  const declared = FACT_DECLARATIONS[key as FactKey]?.label;
  return CHAT_FIELD_WORDS[key] ?? declared?.toLowerCase() ?? CHAT_COPY.fallbackFact;
}

export function factsLine(keys: readonly string[], questions: readonly ChatQuestion[]): string {
  return keys.map((key) => factWords(key, questions)).join(", ");
}

export interface LineContext {
  language: ChatLanguage;
  onSale: boolean;
  questions: readonly ChatQuestion[];
}

/** What a stored message says, from its kind, its key and the product as it stands now (D1: no value is ever stored). */
export function lineOf(message: ChatMessageDTO, context: LineContext): string {
  switch (message.kind) {
    case CHAT_MESSAGE_KIND.SHOP_TEXT:
      return message.text ?? "";
    case CHAT_MESSAGE_KIND.SAVED_SET:
      return context.onSale ? CHAT_COPY.savedOnSale : CHAT_COPY.saved(factsLine(message.facts, context.questions));
    case CHAT_MESSAGE_KIND.UNDONE_SET:
      return CHAT_COPY.undone(factsLine(message.facts, context.questions));
    case CHAT_MESSAGE_KIND.SUGGESTION:
      return CHAT_COPY.suggestionWritten(message.facts.length);
    case CHAT_MESSAGE_KIND.PUT_ON_SALE:
      return CHAT_COPY.putOnSale;
    default:
      return message.sentence ? sentenceFor(message.sentence, context.language) : "";
  }
}

/** The product made in the form opens on what is still open (A10); with nothing open the chat says so (C1 Empty). */
export function openingLine(message: ChatMessageDTO, context: LineContext & { nothingOpen: boolean }): string {
  if (message.sentence === CHAT_SENTENCE.OPENED_EXISTING && context.nothingOpen) return CHAT_COPY.openedNone;
  return lineOf(message, context);
}
