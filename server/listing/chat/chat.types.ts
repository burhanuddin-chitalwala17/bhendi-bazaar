import type { SaleItem } from "@server/catalog/product-draft.types";
import type { ChatQuestion } from "../listing-questions.types";
import type { AssistRefusal } from "../assist.types";

/** The language of a chat's own sentences: the latest read message's (listing-chat D1, Q15). */
export const CHAT_LANGUAGE = { EN: "EN", HI: "HI", GU: "GU", UR: "UR", HINGLISH: "HINGLISH" } as const;
export type ChatLanguage = (typeof CHAT_LANGUAGE)[keyof typeof CHAT_LANGUAGE];

/** Who a message is from. The TRD names this kind SHOP, matching the vocabulary (Q19). */
export const CHAT_AUTHOR = { SHOP: "SHOP", TEAM: "TEAM", CHAT: "CHAT" } as const;
export type ChatAuthorKind = (typeof CHAT_AUTHOR)[keyof typeof CHAT_AUTHOR];

export const CHAT_MESSAGE_KIND = {
  SHOP_TEXT: "SHOP_TEXT",
  CHAT_SENTENCE: "CHAT_SENTENCE",
  SAVED_SET: "SAVED_SET",
  UNDONE_SET: "UNDONE_SET",
  SUGGESTION: "SUGGESTION",
  PUT_ON_SALE: "PUT_ON_SALE",
} as const;
export type ChatMessageKind = (typeof CHAT_MESSAGE_KIND)[keyof typeof CHAT_MESSAGE_KIND];

export const CHAT_SET_KIND = { ANSWERS: "ANSWERS", NUMBERS: "NUMBERS", COPY: "COPY" } as const;
export type ChatSetKind = (typeof CHAT_SET_KIND)[keyof typeof CHAT_SET_KIND];

/**
 * The chat's own sentences a row may name. A key, never words: the device writes them in the chat's language (D8), and a
 * parameter is only a fact key held in `facts`. Later units add the keys they write.
 */
export const CHAT_SENTENCE = {
  /** The first message of a new product, stored once its draft exists. */
  OPENED_NEW: "openedNew",
  /** The first message of a product made without the chat (R11). */
  OPENED_EXISTING: "openedExisting",
  READY: "ready",
  OFF_TOPIC: "offTopic",
} as const;
export type ChatSentence = (typeof CHAT_SENTENCE)[keyof typeof CHAT_SENTENCE];

/** The most a shop's own typed words may be (D1, H4). */
export const CHAT_TEXT_MAX = 2_000;
/** Messages per page (R15). */
export const CHAT_PAGE_SIZE = 30;

/** One line of a chat. A saved set names fact keys; the values come from the product as it stands now (D1). */
export interface ChatMessageDTO {
  id: string;
  createdAt: string;
  author: {
    kind: ChatAuthorKind;
    /** Another member's name; null for the viewer's own, the team and the chat itself (R14). */
    name: string | null;
    /** Written by the person reading, so the device can tell their own from another member's. */
    mine: boolean;
  };
  kind: ChatMessageKind;
  /** Only the shop's own words. */
  text: string | null;
  sentence: ChatSentence | null;
  facts: string[];
  setKind: ChatSetKind | null;
}

/** Whether a typed message can be read now (R13, Q11): a limit or a switch is a refusal the device words itself. */
export interface ChatReadingDTO {
  available: boolean;
  /** Why not: the assistant's own refusal codes; null when it is available. */
  refusal: AssistRefusal | null;
  until: string | null;
}

/** What the chat shows of the product: enough to say what is left, never an answer's value. */
export interface ChatProductDTO {
  id: string;
  name: string | null;
  /** The version a set is compared against (listing-drafts D11). */
  version: number;
  onSale: boolean;
  /** Its category, so "Same as…" offers the shop's latest in it first (D6). */
  categoryId?: string | null;
  /** Fields still holding a suggestion nobody has checked: "{n} things we wrote for you haven't been checked." under the ready line (ux.md C7 Partial). */
  marked?: number;
  /** The cover and the price (paise) as saved, for the ready card (sale-preview P1); null until set. */
  thumbnail?: string | null;
  /** The gallery in order and the key features, so the preview beside the chat is the form's own (auto-listing). */
  media?: Array<{ kind: string; ref: string; isThumbnail: boolean }>;
  keyFeatures?: string[];
  /** Packed weight in kilograms, as saved, for the preview's inline edit. */
  weight?: number | null;
  /** The saved description, for the live preview panel beside the chat (sale-preview Q1). */
  description?: string | null;
  price?: number | null;
  /** What each pickup location holds now, so "In stock at {location}" can show it and a set can name the count seen (D7). */
  stock?: Array<{ orgAddressId: string; quantity: number }>;
  /** What Put on sale would still refuse for. Empty on a product on sale. */
  missing: SaleItem[];
}

/** `GET /api/org/[orgId]/products/[id]/chat`, the first page: the chat's state and its latest 30 messages, oldest first. */
export interface ChatDTO {
  chatId: string;
  /** The chat's language; English while reading is paused or the feature is off (D8). */
  language: ChatLanguage;
  product: ChatProductDTO;
  messages: ChatMessageDTO[];
  /** More messages before the first one shown. */
  hasMore: boolean;
  /** Open questions in the order the chat walks them (D2). */
  questions: ChatQuestion[];
  noType: boolean;
  /** The product's type asks "Pack of": "₹500 for 3" may be a set (D7). */
  packOf: boolean;
  /** `saleMinimum` is met and the product is still a draft: the chat says it is ready (C7). */
  ready: boolean;
  reading: ChatReadingDTO;
}

/** `GET …/chat?before=<id>` (earlier) or `?after=<id>` (new since): messages only. */
export interface ChatPageDTO {
  messages: ChatMessageDTO[];
  hasMore: boolean;
}

/** What a command passes `recordMessage` after it commits. */
export interface RecordMessageInput {
  productId: string;
  authorKind: ChatAuthorKind;
  authorId?: string | null;
  kind: ChatMessageKind;
  text?: string;
  sentence?: ChatSentence;
  facts?: readonly string[];
  setKind?: ChatSetKind;
  /** The device's id for a set; a seen one writes nothing (D3). */
  setId?: string;
}

/** `POST …/chat/switch`: the shop moved between the chat and the form (R17, D11). */
export const CHAT_SWITCH = { TO_FORM: "FORM", TO_CHAT: "CHAT" } as const;
export type ChatSwitchTo = (typeof CHAT_SWITCH)[keyof typeof CHAT_SWITCH];

/** The words a refused set or undo carries; the device shows them as they are (ux.md "Changes after sign-off"). */
export const CHAT_MESSAGE = {
  UNDO_REFUSED: "This changed since — Undo isn't possible now.",
  NO_PACK_OF: "This kind of product has no 'Pack of'. Give the price for one, or name the set in its name.",
  NOT_ASKED: "This kind of product doesn't ask that.",
  UNREADABLE: "That answer isn't one this question takes.",
  NOTHING_TO_COPY: "None of that product's answers fit this one.",
  SET_ID_TAKEN: "That set belongs to another chat.",
  CATEGORY_FIRST: "Choose what it is first, then answer.",
  STOCK_UNSEEN: "Open the product again to see its current stock first.",
  OWN_PRODUCT: "Pick a different product to copy from.",
  READ_FAILED: "Couldn't read that just now. Pick an answer or try again.",
} as const;

/** What an answer, field or number was read from, which the server checks and never believes (D3, Q18). */
export interface ChatSetSources {
  /** The device's id of the read (`CHAT_READ`) that produced this answer; the server decides whether the reply holds it. */
  askId?: string;
}

/** A shop's typed fields, changed inline from the suggestion card (C3). */
export interface ChatSetFields {
  name?: string;
  description?: string;
  keyFeatures?: string[];
  categoryId?: string;
}

/** The numbers card's confirmed values (D7): rupees as typed, grams, and each stock row with the count the shop saw. */
export interface ChatSetNumbers {
  price?: number;
  mrp?: number;
  weightGrams?: number;
  stock?: Array<{ orgAddressId: string; quantity: number; seenQuantity?: number }>;
  /** "₹500 for a set of 3": the price stays as typed and "Pack of" becomes 3; a per-piece figure is never sent (Q16). */
  packQuantity?: number;
  askId?: string;
  /** The shop saw "unusual for {category}" and kept the figure. */
  confirmUnusual?: boolean;
}

/** `POST …/chat/sets` (D3). Parsed by `chatSetSchema`; the values are untrusted until the server has checked each. */
export interface ChatSetInput {
  setId: string;
  setKind: ChatSetKind;
  seenVersion: number;
  answers?: Record<string, string | number | boolean>;
  /** Per answer key. */
  sources?: Record<string, ChatSetSources>;
  fields?: ChatSetFields;
  numbers?: ChatSetNumbers;
  /** A COPY set only: the source product, and optionally which of the previewed answers (all by default). */
  fromProductId?: string;
  keys?: string[];
  /** "Save and send to {marketplace}" on a product on sale: the one marketplace named; the route sends after the set saved (sale-preview D6). */
  sendTo?: string;
}

/** The send beside a saved set (sale-preview D6): the marketplaces kept and dropped (listing never imports channels, so by name), or that it could not be queued. */
export interface ChatSendResultDTO {
  sent?: { kept: string[]; dropped: Array<{ channel: string; reason: string }> } | null;
  sendFailed?: boolean;
}

/** What a saved set answers: the version the device adopts, what changed, its message and whether Undo is there (D3). */
export interface ChatSetSavedDTO extends ChatSendResultDTO {
  status: "saved";
  version: number;
  facts: string[];
  /** Null when the message could not be written: the set still saved and shows from the product, Undo is not available. */
  messageId: string | null;
  undoAvailable: boolean;
  /** A resent set: nothing was written again. */
  replayed: boolean;
}

/** A price far outside what the category sells for asks to be typed again; nothing was saved (D7). */
export interface ChatSetUnusualDTO {
  status: "unusual";
  field: "price" | "mrp";
  category: string | null;
}

export type ChatSetResult = ChatSetSavedDTO | ChatSetUnusualDTO;

/** `POST …/chat/undo`. */
export interface ChatUndoInput {
  messageId: string;
  seenVersion: number;
}

/** One number the shop said, as digits turned into a number; the unit as said. Nothing is saved before the shop confirms (D4, D7). */
export interface ChatReadNumberDTO {
  kind: "price" | "mrp" | "stock" | "weight";
  amount: number;
  unit: string | null;
}

/**
 * `POST …/chat/read` (D4): what the model made of one typed message, to show back and confirm. `intent` is one of `ANSWER`,
 * `FIELD`, `NUMBERS`, `OFF_TOPIC`, `NONE`; only the parts of that intent are present. Labels come from the product's own
 * questions, so the device shows "Cotton?" without a second read.
 */
export interface ChatReadResult {
  askId: string;
  intent: "ANSWER" | "FIELD" | "NUMBERS" | "OFF_TOPIC" | "NONE";
  /** The language the message was written in; null when the reply was unusable. */
  language: ChatLanguage | null;
  fact?: { key: string; label: string };
  answers?: Array<{ key: string; label: string }>;
  field?: "name" | "description" | "keyFeatures";
  text?: string;
  features?: string[];
  numbers?: ChatReadNumberDTO[];
  /** "₹500 for 3": the count of the set; never divided (Q16). */
  perSet?: { count: number } | null;
  /** The ask id was seen: nothing was called or charged again. */
  replayed: boolean;
  /** A phone number, email, handle or link was left out of what was read (programme Q35). Unknown on a replay, so false there. */
  contactStripped?: boolean;
}

export interface ChatUndoResult {
  version: number;
  facts: string[];
  messageId: string | null;
}

/** `GET …/chat/copy-preview?from=` (D6): what "Copy answers" would do, in the shapes C6 words. Keys, never values. */
export interface CopyPreviewDTO {
  from: { id: string; name: string | null; category: string | null };
  /** The answers that would be copied. */
  copies: string[];
  /** Of those, the ones the shop had given that would be replaced. */
  replaces: string[];
  /** Questions this product's type asks, unanswered, that the source cannot answer. */
  lacks: string[];
  sameCategory: boolean;
}

/** What `ChatUndo.previous` holds: enough to put each answer, field and number back through the same command. */
export interface ChatUndoPrevious {
  onSale: boolean;
  setKind: ChatSetKind;
  facts: Record<string, { value: string | number | boolean; origin: string } | null>;
  measurements: Record<string, { value: string | number | boolean; origin: string } | null>;
  fields: { name?: string | null; description?: string | null; keyFeatures?: string[]; categoryId?: string | null };
  /** Paise, only for what the set touched. On a draft the product's columns; on sale what the form shows: `price` what buyers pay, `mrpPaise` the printed maximum, both when either was touched. */
  money?: { price?: number | null; mrpPaise?: number | null };

  /** Kilograms. */
  weight?: number | null;
  /** Every key the set named, for the line Undo writes. */
  keys: string[];
}

/** The stock counts a set changed: what each row held and what the set saved, so Undo is a compare-and-set against `saved`. */
export interface ChatUndoStockRow {
  orgAddressId: string;
  previous: number | null;
  saved: number;
}
