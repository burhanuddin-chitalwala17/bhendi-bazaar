import { z } from "zod";

/** Automatic replies to DMs (social-selling/enquiry-autoreplies): the closed sets, limits and shapes. */

/** The common questions (R4, Q3), in the order a message is matched: "cash on delivery" is COD before delivery. */
export const QUESTION = {
  COD: "COD",
  RETURNS: "RETURNS",
  DELIVERY: "DELIVERY",
  WHERE: "WHERE",
  HOW_TO_ORDER: "HOW_TO_ORDER",
} as const;
export type QuestionId = (typeof QUESTION)[keyof typeof QUESTION];
export const QUESTIONS = Object.values(QUESTION) as readonly QuestionId[];

/** What the sink does with a buyer's message (D2). */
export const AUTO_DECISION = {
  GREET: "GREET",
  ANSWER: "ANSWER",
  HANDOVER: "HANDOVER",
  QUIET: "QUIET",
  /** A price, stock or size question about the one product the chat is about (product-answers D3). */
  PRODUCT: "PRODUCT",
  /** A product question with none or several in view: up to three products offered as buttons (product-answers D4). */
  WHICH_ONE: "WHICH_ONE",
  /** "Tell me when it's back" tapped under an out-of-stock card (product-answers D5). */
  BACK_IN_STOCK: "BACK_IN_STOCK",
} as const;

/** What a product answer says of stock (product-answers D3, ADR-0023): an auction's hold before anything else. */
export const PRODUCT_STATE = {
  IN_STOCK: "in_stock",
  OUT_OF_STOCK: "out_of_stock",
  AUCTION: "auction",
} as const;
export type ProductState = (typeof PRODUCT_STATE)[keyof typeof PRODUCT_STATE];

export const HANDOVER_REASON = {
  /** The buyer tapped "Talk to the shop" (R6). */
  ASKED: "asked",
  /** Nothing the replies know matched (R5, A6). */
  UNMATCHED: "unmatched",
} as const;
export type HandoverReason = (typeof HANDOVER_REASON)[keyof typeof HANDOVER_REASON];

export const QUIET_REASON = {
  OFF: "off",
  /** A comment thread is comment-automations' to answer, never this. */
  NOT_A_DM: "not_a_dm",
  /** A member replied in this chat within the pause (R7, Q5). */
  PAUSED: "paused",
  /** The greeting is waiting out its delay: a buyer typing fast is answered once (hazard). */
  GREETING_PENDING: "greeting_pending",
  /** Already handed to a person; saying so again would be noise (hazard: a loop). */
  HANDED_OVER: "handed_over",
  /** Too many automatic replies in this chat this hour: two bots answering each other stop here (hazard). */
  LOOP_LIMIT: "loop_limit",
} as const;
export type QuietReason = (typeof QUIET_REASON)[keyof typeof QUIET_REASON];

export type AutoDecision =
  | { kind: typeof AUTO_DECISION.GREET }
  | { kind: typeof AUTO_DECISION.ANSWER; question: QuestionId }
  | { kind: typeof AUTO_DECISION.HANDOVER; reason: HandoverReason }
  | { kind: typeof AUTO_DECISION.PRODUCT; productId: string; tapped: boolean }
  | { kind: typeof AUTO_DECISION.WHICH_ONE; productIds: string[] }
  | { kind: typeof AUTO_DECISION.BACK_IN_STOCK; productId: string }
  | { kind: typeof AUTO_DECISION.QUIET; reason: QuietReason };

/** The greeting's two languages (Q1, Q10). */
export const GREETING_LANGUAGE = { EN: "en", HI: "hi" } as const;
export type GreetingLanguage = (typeof GREETING_LANGUAGE)[keyof typeof GREETING_LANGUAGE];

/** What a button we sent carries back (R3, R8): `AR:Q:<question>` or `AR:TALK`. */
export const BUTTON_PREFIX = "AR:";
export const TALK_BUTTON = `${BUTTON_PREFIX}TALK`;
export const questionButton = (question: QuestionId) => `${BUTTON_PREFIX}Q:${question}`;
/** A product offered by which-one (`AR:P:<id>`) and an out-of-stock card's back-in-stock button (`AR:B:<id>`): product-answers D4, D5. */
export const productButton = (productId: string) => `${BUTTON_PREFIX}P:${productId}`;
export const backInStockButton = (productId: string) => `${BUTTON_PREFIX}B:${productId}`;

/** Products offered when the question names none (D4): WhatsApp's reply buttons stop at three. */
export const WHICH_ONE_MAX = 3;
/** A reply button's label on both platforms, in characters; Instagram cuts a longer one. */
export const BUTTON_TITLE_MAX = 20;
/** The shop's recent published posts whose products which-one ranks (D4). */
export const WHICH_ONE_RECENT_POSTS = 20;

/** What the Inbox's daily strip counts (product-answers D6, R7). */
export const AUTO_ANSWER_KIND = { PRODUCT: "PRODUCT" } as const;
export type AutoAnswerKind = (typeof AUTO_ANSWER_KIND)[keyof typeof AUTO_ANSWER_KIND];
export const AUTO_ANSWER_OUTCOME = {
  ANSWERED: "ANSWERED",
  /** Which-one was offered; a tap on it answers it. */
  ASKED_WHICH: "ASKED_WHICH",
  /** Nothing in view to answer, or a product no longer sold: the shop's to answer. */
  NOT_ANSWERED: "NOT_ANSWERED",
} as const;
export type AutoAnswerOutcome = (typeof AUTO_ANSWER_OUTCOME)[keyof typeof AUTO_ANSWER_OUTCOME];

/** One day's product enquiries (R7): received, answered automatically, and the rest. */
export interface ProductEnquiryCounts {
  questions: number;
  answered: number;
  needYou: number;
}

/** The Inbox's daily strip (product-answers ux.md "Daily strip"): yesterday's counts, India day `YYYY-MM-DD`. */
export interface ProductQuestionsStripDTO extends ProductEnquiryCounts {
  day: string;
}

/** Automatic replies in one chat within an hour before the rest are held back (hazard: a loop). */
export const MAX_AUTOMATIC_PER_HOUR = 10;
export const GREETING_MAX = 1_024;
export const WORDING_MAX = 1_024;
/** Instagram's starter questions (Q6). */
export const STARTER_QUESTIONS_MAX = 4;
export const KEYWORDS_MAX = 30;
/** Words or a short phrase; letters, marks, digits and spaces (Q4). */
export const AUTO_KEYWORD_PATTERN = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ]{0,39}$/u;

const questionPart = z.object({
  enabled: z.boolean().optional(),
  /** The shop's own list; absent means the defaults (Q4). */
  keywords: z.array(z.string().trim().regex(AUTO_KEYWORD_PATTERN)).max(KEYWORDS_MAX).optional(),
  /** The shop's rewording of the answer (Q3); absent means the answer drawn from its settings. */
  wording: z.string().trim().min(1).max(WORDING_MAX).optional(),
});

/** `AutoReplySettings.parts`: each part's own switch, on unless turned off (ux.md journey 7). */
export const autoReplyParts = z.object({
  greeting: z.object({ enabled: z.boolean().optional() }).optional(),
  /** Product answers (product-answers ux.md "Switch"): on unless turned off. */
  products: z.object({ enabled: z.boolean().optional() }).optional(),
  questions: z.partialRecord(z.enum(QUESTIONS as [QuestionId, ...QuestionId[]]), questionPart).optional(),
});
export type AutoReplyParts = z.infer<typeof autoReplyParts>;

/** A save from the settings page: every field optional, the version it saw required. */
export const autoReplySettingsChange = z
  .object({
    enabled: z.boolean().optional(),
    greetingEn: z.string().trim().min(1).max(GREETING_MAX).nullable().optional(),
    greetingHi: z.string().trim().min(1).max(GREETING_MAX).nullable().optional(),
    parts: autoReplyParts.optional(),
    starterQuestions: z
      .array(z.enum(QUESTIONS as [QuestionId, ...QuestionId[]]))
      .max(STARTER_QUESTIONS_MAX)
      .refine((ids) => new Set(ids).size === ids.length)
      .optional(),
    version: z.number().int().min(0),
  })
  .strict();
export type AutoReplySettingsChange = z.infer<typeof autoReplySettingsChange>;

/** One question as the settings and `decide` see it. */
export interface AutoReplyQuestion {
  id: QuestionId;
  enabled: boolean;
  keywords: readonly string[];
  /** Whether the shop rewrote the answer; the words themselves are U2's render. */
  wording: string | null;
}

export interface AutoReplySettingsDTO {
  enabled: boolean;
  /** The shop's greeting, or the pre-filled one with `{name}` and `{shop}` to fill (Q1). */
  greeting: { en: string; hi: string };
  greetingOn: boolean;
  /** Product questions answered with the live card (product-answers ux.md "Switch"). */
  productsOn: boolean;
  questions: AutoReplyQuestion[];
  starterQuestions: QuestionId[];
  version: number;
}

/** Where a question's answer comes from, as the settings tab names it (D4, Q8). */
export const ANSWER_SOURCE = {
  RETURN_POLICY: "return_policy",
  ADDRESS: "address",
  STORE: "store",
  /** COD and delivery have no setting yet: only the shop's own words answer them (Q8). */
  OWN_WORDS: "own_words",
} as const;
export type AnswerSource = (typeof ANSWER_SOURCE)[keyof typeof ANSWER_SOURCE];

/** A button as the tab and Try it draw it. */
export interface AutoButtonDTO {
  payload: string;
  title: string;
}

export interface AutoReplyQuestionView extends AutoReplyQuestion {
  source: AnswerSource;
  /** What a buyer is told, or null: then it is not offered and the tab says how to add one (ux: Partial). */
  answer: string | null;
}

/** The Auto-replies tab (ux.md): the settings and everything read live around them. */
export interface AutoRepliesTabDTO {
  settings: AutoReplySettingsDTO;
  questions: AutoReplyQuestionView[];
  /** The greeting as a buyer sees it, in English, with its buttons. */
  preview: { text: string; buttons: AutoButtonDTO[] };
  /** "Mon–Sat 10 am–9 pm", or null when no day has hours. */
  hoursLine: string | null;
  /** The away line as it reads, or null when there are no hours to name. */
  awayLine: string | null;
  greetingDelaySeconds: number;
  botPauseHours: number;
  /** Connected platforms: none is ux's Not connected; Instagram shows the starter questions. */
  connected: { instagram: boolean; whatsapp: boolean };
  week: { answered: number; handedOver: number };
}

/** The greeting's wait and the pause after a member replies, as the tab's chips offer them (Q7, Q12). */
export const GREETING_DELAY_CHOICES = [0, 30, 60] as const;
export const BOT_PAUSE_CHOICES = [1, 2, 12] as const;

export const autoReplyTimingChange = z
  .object({
    greetingDelaySeconds: z.union([z.literal(0), z.literal(30), z.literal(60)]).optional(),
    botPauseHours: z.union([z.literal(1), z.literal(2), z.literal(12)]).optional(),
  })
  .strict();
export type AutoReplyTimingChange = z.infer<typeof autoReplyTimingChange>;

/** Try it (D8): a typed message or a tapped button, and what the pretend chat has seen so far. */
export const autoReplyTry = z
  .object({
    text: z.string().trim().max(1_000).nullable(),
    button: z.string().max(200).nullable(),
    first: z.boolean(),
    handedOver: z.boolean(),
  })
  .strict();
export type AutoReplyTry = z.infer<typeof autoReplyTry>;

export interface AutoReplyTryDTO {
  replies: Array<{ text: string; buttons: AutoButtonDTO[] }>;
  /** Seconds the greeting would wait, shown as "typing…"; null when the reply goes at once. */
  waitSeconds: number | null;
  handedOver: boolean;
}
