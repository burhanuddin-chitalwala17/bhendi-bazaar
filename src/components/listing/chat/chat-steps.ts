import { saleItemStep } from "@/components/shared/forms/product/draft-payload";
import type { ChatQuestion } from "@server/listing/listing-questions.types";
import { MINIMUM_ANSWER } from "@server/listing/listing-questions.types";
import { DRAFT_STEPS, type DraftStep } from "@server/catalog/product-draft.types";

/** The form step holding the chat's open question (A9): a sale-minimum item has its own step, a fact lives on its question's. */
export function stepOfQuestion(question: ChatQuestion | undefined): DraftStep | null {
  if (!question) return null;
  if (question.answer === MINIMUM_ANSWER) return saleItemStep(question.key);
  return DRAFT_STEPS.find((step) => step === question.step) ?? null;
}

/** The step a `?step=` asks for; anything else is ignored, so a typed address never picks the step by accident. */
export function askedStep(value: string | string[] | null | undefined): DraftStep | null {
  return typeof value === "string" ? (DRAFT_STEPS.find((step) => step === value) ?? null) : null;
}
