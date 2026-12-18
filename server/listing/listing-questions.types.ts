import type { Channel } from "@server/shared/channels";
import type { AnswerKind, FactKey, MeasureKey, Unit } from "./listing-facts";

/** The form step every question lives on today: the type's facts and measures are all on Details (product-form D1). */
export const QUESTION_STEP = { DETAILS: "details" } as const;
export type QuestionStep = (typeof QUESTION_STEP)[keyof typeof QUESTION_STEP];

/** A measure is answered with a number in the type's unit; facts say their own way (`ANSWER`). */
export const MEASURE_ANSWER = "measure" as const;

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
}

/** `GET /api/org/[orgId]/products/[id]/questions`: every open question, ranked; the device shows three. */
export interface ListingQuestionsDTO {
  questions: ListingQuestion[];
  /** No type yet, so its questions are unknown; the device words it by whether a category is chosen (decisions Q40). */
  noType: boolean;
}
