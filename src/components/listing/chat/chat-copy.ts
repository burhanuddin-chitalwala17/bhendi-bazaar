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

/** The photo sheet's words (ux.md C2); the notes box and the writing lines are ai-listing-assist's own (`ASSIST_COPY`). */
export const PHOTO_COPY = {
  title: "Photos and a few words",
  slots: ["Front", "Back", "Close-up", "Label"],
  addMore: "+ Add more",
  count: (n: number, note: string) => `${n} ${n === 1 ? "photo" : "photos"} · ${note}`,
  allClear: (n: number) => (n === 1 ? "it looks clear and bright." : n === 2 ? "both look clear and bright." : "all look clear and bright."),
  closeUpHint: "A close-up of the print helps buyers most.",
  tellUs: "Tell us about it",
  writeIt: "Write it for me",
  myself: "I'll write it myself",
  addAPhotoFirst: "Add a photo first — we write from your photos.",
  uploadFailed: "Couldn't upload",
  waiting: "Waiting to upload",
  uploading: "Uploading",
  tryAgain: "Try again",
  remove: "Remove",
  slotAria: (label: string) => `Add a photo: ${label}`,
  close: "Close",
} as const;

/** The suggestion card and what comes round it (ux.md C3). */
export const SUGGEST_COPY = {
  wrote: "Here's what we wrote. Check it and change anything.",
  couldWrite: "Here's what we could write. Check it and change anything.",
  name: "Name",
  description: "Description",
  keyFeatures: "Key features",
  category: "Category",
  change: "Change",
  useThis: "Use this",
  saveChange: "Save",
  cancel: "Cancel",
  onSale: "Buyers see this only after you use it.",
  neededFirst: "Needed first",
  whatIsIt: "What is it?",
  somethingElse: "Something else",
  meanwhile: "Meanwhile — what is it?",
  nameMyself: "What is it? Give it a short name.",
  describeMyself: "Describe it in a few lines — what it is, what it's made of, its size.",
  couldntSave: "Couldn't save that just now. Try again.",
} as const;

/** The question card's chat-only words (ux.md C4, C9). */
export const CARD_COPY = {
  lead: "Buyers will want to know",
  back: "‹ Back",
  skip: "Skip ›",
  next: "Next ›",
  firstQuestion: "This is the first question.",
  review: "Check your answers before saving them.",
  skipped: "Skipped",
  notSure: "Not sure",
  save: "Save answers",
  change: "Change",
  undo: "Undo",
  onSaleSave: "Buyers see these as soon as you save.",
  saveFailed: "Couldn't save these just now. Your answers are kept — try again.",
  tryAgain: "Try again",
  switchSaved: (n: number) => `Your ${n} ${n === 1 ? "answer" : "answers"} so far are saved.`,
  savedInForm: (facts: string) => `Saved in the form: ${facts}.`,
  notSentYet: "Not sent yet",
  sending: "Sending…",
  notSavedYet: "Not saved yet — we'll keep trying.",
  whichShouldItBe: "Which should it be?",
  keepMine: "Keep mine",
  useTheirs: "Use theirs",
  putOnSaleElsewhere: "This was put on sale on another device. Your waiting answers will change it for buyers — send them?",
  send: "Send",
  discard: "Discard",
  reviewAria: "Your answers",
  teamReason: "Why are you changing this?",
  /** Until the numbers card (unit 6), the minimum's price, stock and weight are the form's. */
  numbersInForm: "Price, stock and packed weight are added in the form for now.",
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

/** What a card says while a typed answer is not read (ux.md C4 Refused, Q11). */
export const READ_COPY = {
  paused: "Suggestions are paused, so I can't read typed answers right now — tap an answer above.",
  off: "Typed answers can't be read right now — tap an answer above.",
  noMatch: (question: string) => `I couldn't match that to ${question}. Pick one of these, or say it another way.`,
  slow: "Reading your answer…",
  gaveUp: "I couldn't read that just now. Tap an answer above, or try again.",
  askAgain: "No, ask again",
  readBack: (fact: string, answer: string) => `${fact}: ${answer}?`,
} as const;

/** The lines the chat writes while a suggestion is made and when it is not (ux.md C3, ai-listing-assist's own failure words). */
export const WRITING_COPY = {
  couldntUse: "We couldn't use what came back. Fill it in yourself, or try again.",
} as const;
