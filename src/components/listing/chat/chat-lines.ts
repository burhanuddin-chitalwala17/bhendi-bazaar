import { FACT_DECLARATIONS, type FactKey } from "@server/listing/listing-facts";
import type { ChatQuestion } from "@server/listing/listing-questions.types";
import { CHAT_MESSAGE_KIND, CHAT_SENTENCE, CHAT_SET_KIND, type ChatMessageDTO, type ChatLanguage } from "@server/listing/chat/chat.types";
import { CHAT_COPY, CHAT_FIELD_WORDS, DEVICE_SENTENCE, sentenceFor } from "./chat-copy";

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
  /** Where a copied set came from, by its message id: the name is the device's, never stored (D1). */
  copiedFrom?: Readonly<Record<string, string>>;
}

/** "Saved: fabric, fit." or, on a product on sale, "Saved — buyers see it now." in the chat's language (C1 Success). */
export function savedLine(facts: readonly string[], context: LineContext): string {
  return context.onSale
    ? sentenceFor(DEVICE_SENTENCE.SAVED_ON_SALE, context.language)
    : sentenceFor(DEVICE_SENTENCE.SAVED, context.language, { facts: factsLine(facts, context.questions) });
}

/** What a stored message says, from its kind, its key and the product as it stands now (D1: no value is ever stored). */
export function lineOf(message: ChatMessageDTO, context: LineContext): string {
  switch (message.kind) {
    case CHAT_MESSAGE_KIND.SHOP_TEXT:
      return message.text ?? "";
    case CHAT_MESSAGE_KIND.SAVED_SET: {
      const source = context.copiedFrom?.[message.id];
      if (source && message.setKind === CHAT_SET_KIND.COPY) return sentenceFor(DEVICE_SENTENCE.COPIED, context.language, { k: message.facts.length, name: source });
      return savedLine(message.facts, context);
    }
    case CHAT_MESSAGE_KIND.UNDONE_SET:
      return sentenceFor(DEVICE_SENTENCE.UNDONE, context.language, { facts: factsLine(message.facts, context.questions) });
    case CHAT_MESSAGE_KIND.SUGGESTION:
      return sentenceFor(message.facts.length === 1 ? DEVICE_SENTENCE.WRITTEN_ONE : DEVICE_SENTENCE.WRITTEN, context.language, { n: message.facts.length });
    case CHAT_MESSAGE_KIND.PUT_ON_SALE:
      return sentenceFor(DEVICE_SENTENCE.ON_SALE_LINE, context.language);
    default:
      return message.sentence ? sentenceFor(message.sentence, context.language) : "";
  }
}

/** The product made in the form opens on what is still open (A10); with nothing open the chat says so (C1 Empty). */
export function openingLine(message: ChatMessageDTO, context: LineContext & { nothingOpen: boolean }): string {
  if (message.sentence === CHAT_SENTENCE.OPENED_EXISTING && context.nothingOpen) return sentenceFor(DEVICE_SENTENCE.OPENED_NONE, context.language);
  return lineOf(message, context);
}
