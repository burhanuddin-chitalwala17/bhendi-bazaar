import type { SaleItem } from "@server/catalog/product-draft.types";
import type { Channel } from "@server/shared/channels";
import type { AnswerKind, FactKey, MeasureKey, Unit } from "./listing-facts";

/** The form step every question lives on today: the type's facts and measures are all on Details (product-form D1). */
export const QUESTION_STEP = { DETAILS: "details" } as const;
export type QuestionStep = (typeof QUESTION_STEP)[keyof typeof QUESTION_STEP];

/** A measure is answered with a number in the type's unit; facts say their own way (`ANSWER`). */
export const MEASURE_ANSWER = "measure" as const;

/**
 * Where a question sits in the chat's walk (listing-chat D2, Q2): what Put on sale needs, what Bhendi-Bazaar.Com requires of
 * the type, the type's other facts, then what only a connected marketplace asks.
 */
export const QUESTION_SECTION = { MINIMUM: "MINIMUM", REQUIRED: "REQUIRED", TYPE: "TYPE", MARKETPLACE: "MARKETPLACE" } as const;
export type QuestionSection = (typeof QUESTION_SECTION)[keyof typeof QUESTION_SECTION];

/** One card per fact or measure, from the type and readiness, never a model (ai-listing-assist D14, hld.md D9). */
export interface ListingQuestion {
  key: FactKey | MeasureKey;
  /** In the type's words: `Fabric` where the type says so, else the vocabulary's label. */
  label: string;
  answer: AnswerKind | typeof MEASURE_ANSWER;
  /** For a measure, the type's fixed unit. */
  unit: Unit | null;
  /** For a choice, the permitted answers this shop may pick (the platform's and its own); else empty. */
  options: Array<{ key: string; label: string }>;
  /** Who asks: `store` first when Bhendi-Bazaar.Com requires it, then each enabled marketplace in display order. */
  askedBy: Channel[];
  step: QuestionStep;
  /** `REQUIRED`, `TYPE` or `MARKETPLACE`; the form's list holds `REQUIRED` and `MARKETPLACE` only (decisions Q41). */
  section: QuestionSection;
}

/** An item of the sale minimum the chat asks as a card or routes to its numbers card (listing-chat D2); the device words it. */
export const MINIMUM_ANSWER = "minimum" as const;
export interface MinimumQuestion {
  key: SaleItem;
  answer: typeof MINIMUM_ANSWER;
  unit: null;
  options: [];
  askedBy: Channel[];
  step: QuestionStep;
  section: typeof QUESTION_SECTION.MINIMUM;
}

/** What the chat walks: the minimum's open items, then facts and measures by section (listing-chat D2). */
export type ChatQuestion = ListingQuestion | MinimumQuestion;

/** The chat's own read of the open questions, already in the order it walks them. */
export interface ChatQuestionsDTO {
  questions: ChatQuestion[];
  noType: boolean;
  /** The type asks "Pack of", so "₹500 for 3" can be saved as a set (listing-chat D7, Q16); false with no type. */
  packOf: boolean;
}

/** `GET /api/org/[orgId]/products/[id]/questions`: every open question, ranked; the device shows three. */
export interface ListingQuestionsDTO {
  questions: ListingQuestion[];
  /** No type yet, so its questions are unknown; the device words it by whether a category is chosen (decisions Q40). */
  noType: boolean;
}
