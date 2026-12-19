import type { SaleItem } from "@server/catalog/product-draft.types";
import type { ChatQuestion } from "../listing-questions.types";
import type { AssistRefusal } from "../assist.types";

/** The language of a chat's own sentences: the latest read message's (listing-chat D1, Q15). */
export const CHAT_LANGUAGE = { EN: "EN", HI: "HI", GU: "GU", UR: "UR", HINGLISH: "HINGLISH" } as const;
export type ChatLanguage = (typeof CHAT_LANGUAGE)[keyof typeof CHAT_LANGUAGE];

/** Who a message is from. The TRD's `SELLER` is `SHOP`: the vocabulary guard retires the old word (Q19). */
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

/** `POST …/chat/switch`: the seller moved between the chat and the form (R17, D11). */
export const CHAT_SWITCH = { TO_FORM: "FORM", TO_CHAT: "CHAT" } as const;
export type ChatSwitchTo = (typeof CHAT_SWITCH)[keyof typeof CHAT_SWITCH];
