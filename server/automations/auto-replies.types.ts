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
} as const;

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
  | { kind: typeof AUTO_DECISION.QUIET; reason: QuietReason };

/** The greeting's two languages (Q1, Q10). */
export const GREETING_LANGUAGE = { EN: "en", HI: "hi" } as const;
export type GreetingLanguage = (typeof GREETING_LANGUAGE)[keyof typeof GREETING_LANGUAGE];

/** What a button we sent carries back (R3, R8): `AR:Q:<question>` or `AR:TALK`. */
export const BUTTON_PREFIX = "AR:";
export const TALK_BUTTON = `${BUTTON_PREFIX}TALK`;
export const questionButton = (question: QuestionId) => `${BUTTON_PREFIX}Q:${question}`;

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
    starterQuestions: z.array(z.enum(QUESTIONS as [QuestionId, ...QuestionId[]])).max(STARTER_QUESTIONS_MAX).optional(),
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
  questions: AutoReplyQuestion[];
  starterQuestions: QuestionId[];
  version: number;
}
