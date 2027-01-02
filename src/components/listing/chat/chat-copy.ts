import { CHAT_SENTENCES } from "./chat-sentences-copy";
import { CHAT_LANGUAGE } from "@server/listing/chat/chat.types";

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
  /** The English of the one line the tests and the empty state name; every line the chat writes is a sentence key in five languages (D8). */
  openedNone: CHAT_SENTENCES.openedNone[CHAT_LANGUAGE.EN],
  fallbackFact: "details",
  /** A row's and a product page's entry point (C11). */
  chat: "Chat",
  chatForShop: "Chat for shop",
} as const;

/** The photo sheet's words (ux.md C2); the notes box and the writing lines are ai-listing-assist's own (`ASSIST_COPY`). */
export const PHOTO_COPY = {
  title: "Add your photos",
  autoNote: "Add your photos, then tap Write it for me. We write the listing and make two pictures for you.",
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
  retrying: (attempt: number, of: number) => `That didn't work. Trying again (${attempt} of ${of})…`,
  wrote: "Here's what we wrote. Check it in the preview and tap Edit to change anything.",
  couldWrite: "Here's what we could write. Check it in the preview and tap Edit to change anything.",
  name: "Name",
  description: "Description",
  keyFeatures: "Key features",
  category: "Category",
  change: "Change",
  useThis: "Use this",
  saveChange: "Save",
  editTitle: { name: "Edit the name", description: "Edit the description", keyFeatures: "Edit the key features" },
  keyFeaturesHint: "One per line.",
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
  notANumber: "Type a number.",
  unusualPrice: (category: string | null) => `That's unusual for ${category ?? "this category"}. Check it, then Save again to keep it.`,
  noPlace: "Add a pickup address first, so we know where the stock is.",
  detailsFolded: (n: number) => `${n} more ${n === 1 ? "detail" : "details"} you can add any time.`,
  reopen: "Open",
  moreDetailsTitle: "More details",
  moreDetailsAsk: "Want to add more details, like colour and fabric?",
  moreDetailsWhy: "It's optional. Details help buyers find it and trust it.",
  moreDetailsYes: "Add more details",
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

export { CHAT_SENTENCES, DEVICE_SENTENCE, fill, sentenceFor, type SentenceKey } from "./chat-sentences-copy";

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

/** The message box and what stands round a typed message (ux.md C1, "What a typed message does"). */
export const MESSAGE_COPY = {
  box: "Message",
  send: "Send",
  yes: "Yes",
  tryAgain: "Try again",
  thisProduct: "this product's questions",
  noQuestion: "that",
} as const;

/** The numbers card (ux.md C5): a card's words, so English at every language (Q15). */
export const NUMBERS_COPY = {
  title: "What's the price, how many do you have, and how heavy is it packed?",
  hint: "Type it — e.g. 899, 5 pieces, 300 g.",
  check: "Check these numbers",
  pricePiece: "Price, per piece",
  price: "Price",
  mrp: "MRP",
  stockAt: (location: string) => `In stock at ${location}`,
  pieces: (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`,
  weight: "Packed weight",
  grams: (n: number) => `${n} g`,
  yes: "Yes",
  typeIt: "Type it",
  change: "Change",
  allCorrect: "All correct",
  never: "We only ever use the numbers you give us. Nothing here is filled in for you.",
  /** Amounts arrive formatted with their rupee sign (`formatCurrency`). */
  setOrEach: (x: string, n: number) => `${x} for the set of ${n}, or ${x} each?`,
  asSet: (x: string, n: number) => `The set of ${n}`,
  asSetSaves: (x: string, n: number, each: string) => `Saves price ${x} and Pack of ${n}. About ${each} each, as a guide only.`,
  asEach: (x: string) => `${x} each`,
  asEachSaves: (x: string) => `Saves price ${x} for one.`,
  unusualGeneric: "this kind of product",
  confirmEach: "Tap Yes on each number, or change it.",
  whereKept: "Where is it kept?",
  priceBox: "Price (₹)",
  stockBox: "Stock",
  weightBox: "Packed weight (g)",
  typeRupees: "Type it in rupees",
  failed: "Couldn't save these just now. Your numbers are kept — try again.",
  tryAgain: "Try again",
  reading: "Reading your answer…",
  noLocation: "Where is this kept? Add your shop address once.",
  /** The team cannot add a pickup address for a shop: it says so instead of a stock box that goes nowhere (C5 Many items). */
  noLocationTeam: "This shop has no active pickup address yet, so stock can't be saved. The shop adds one first.",
  addAddress: "Add pickup address",
} as const;

/** "Same as…" (ux.md C6): a card's words, so English. */
export const SAME_COPY = {
  trigger: "Same as…",
  title: "Copy answers from",
  latest: (category: string, name: string) => `Your latest ${category}: ${name}`,
  search: "Search your products",
  searchLabel: "Search your products",
  none: (category: string) => `No other ${category} yet. Answer these here.`,
  confirm: (k: number, name: string) => `Copy these ${k} answers from ${name}?`,
  lacks: (facts: string) => `It doesn't have ${facts}.`,
  replaces: (k: number, facts: string) => `This replaces ${k} answers you gave: ${facts}.`,
  fits: (name: string, category: string, k: number) => `${name} is a ${category}; ${k} of its answers fit.`,
  noneFit: (name: string, category: string) => `None of ${name}'s answers fit a ${category}.`,
  copy: "Copy answers",
  close: "Close",
  failed: "Couldn't copy just now. Try again.",
  tryAgain: "Try again",
  thisCategory: "product",
  untitled: "Untitled",
} as const;

/** The ready line's buttons and the marketplace card (ux.md C7, C8): English, the sentences round them are in `chat-sentences-copy.ts`. */
export const READY_COPY = {
  putOnSale: "Put on sale",
  tryAgain: "Try again",
  stillWaiting: "Still waiting. It may already be on sale — check Products before trying again.",
} as const;

export const MARKET_COPY = {
  answerNow: "Answer now",
  later: "Later",
  title: "For the marketplaces",
  askedBy: (marketplaces: string) => `asked by ${marketplaces}`,
  save: "Save answers",
  saveAndSend: (marketplace: string) => `Save and send to ${marketplace}`,
  sending: "Sending…",
  answer: "Answer",
  openListing: "Open its listing",
  seePlans: "See plans",
  plan: "Selling on marketplaces needs the Channels plan.",
} as const;

/** The two pictures made without being asked for (auto-listing ux.md step 3). */
export const SCENES_COPY = {
  making: "Making pictures of it in a setting…",
  title: (n: number) => (n === 1 ? "A picture we made for you" : `${n} pictures we made for you`),
  keepLabel: (n: number) => (n === 1 ? "Use it" : n === 2 ? "Use both" : "Use them"),
  skip: "Not these",
  kept: "Added to your photos.",
  alt: (n: number) => `Picture ${n} of your product in a setting`,
} as const;
