import type { ChatLanguage, ChatSentence } from "@server/listing/chat/chat.types";

/** The chat frame's English words (listing-chat ux.md copy deck, "Chat frame"); cards add theirs in their own units. */
export const CHAT_COPY = {
  newTitle: "New product",
  switchToForm: "Switch to form",
  backToChat: "Back to chat",
  draftLine: "Draft · saved as you go",
  onSaleLine: "On sale · changes save at once",
  messageBox: "Message",
  send: "Send",
  addPhotos: "Add photos",
  breadcrumbParent: "Products",
  teamLabel: "Bhendi-Bazaar.Com team",
  help: "Help",
  loadingEarlier: "Loading earlier messages…",
  earlierFailed: "Couldn't load earlier messages",
  tryAgain: "Try again",
  newSince: "New since you were here",
  openFailed: "Couldn't open the chat. Try again, or switch to the form.",
  removed: "This draft was removed on another device.",
  backToDrafts: "Back to drafts",
  archived: "This product is archived. Restore it to change it.",
  restore: "Restore",
  messages: "Messages",
  summary: "This product",
  summaryLeft: (n: number) => (n === 0 ? "Nothing left" : n === 1 ? "1 thing left" : `${n} things left`),
  untitled: "Untitled",
  /** A line the chat writes for a set it saved, a set undone and the suggestion (the frame's words for what a stored row says). */
  saved: (facts: string) => `Saved: ${facts}.`,
  savedOnSale: "Saved — buyers see it now.",
  undone: (facts: string) => `Undone — ${facts} back as they were.`,
  suggestionWritten: (n: number) => `${n} ${n === 1 ? "field" : "fields"} written for you · not checked yet`,
  putOnSale: "It's on sale on Bhendi-Bazaar.Com.",
  openedNone: "This product has everything buyers usually ask. To change something, tap Change on any answer, or switch to the form.",
  fallbackFact: "details",
  /** A row's and a product page's entry point (C11). */
  chat: "Chat",
  chatForShop: "Chat for shop",
} as const;

/** What a fact or field key is called inside "Saved: …" (ux.md journey 1: "Saved: sleeve length, fit, wash care."). */
export const CHAT_FIELD_WORDS: Record<string, string> = {
  name: "name",
  description: "description",
  keyFeatures: "key features",
  categoryId: "category",
  price: "price",
  mrp: "MRP",
  stock: "stock",
  weight: "packed weight",
};

type Words = { EN: string } & Partial<Record<ChatLanguage, string>>;

/**
 * Every sentence the chat writes by key (D8). English is the signed-off deck; the other four languages are unit 6's, so a
 * missing one reads in English until then.
 */
export const CHAT_SENTENCES: Record<ChatSentence, Words> = {
  openedNew: {
    EN: "Let's list your product. Add a few photos — the front, the back, a close-up, and the label if it has one.\nThen tell me about it in your own words — English, Hindi, Gujarati, Urdu or Hinglish.",
  },
  openedExisting: { EN: "Here's what buyers still want to know about this product" },
  ready: { EN: "That's everything buyers on Bhendi-Bazaar.Com need. Your product is ready." },
  offTopic: { EN: "I can help with this product's listing — for anything else, use Help." },
};

export function sentenceFor(key: ChatSentence, language: ChatLanguage): string {
  const words = CHAT_SENTENCES[key];
  return words[language] ?? words.EN;
}
