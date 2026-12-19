"use client";

import { Button } from "@/components/ui/button";
import type { ListingQuestion } from "@server/listing/listing-questions.types";
import { BUYERS_ASK_COPY } from "./assist-copy";
import { QUESTIONS_SHOWN } from "./assist-panel";
import type { ProductFormInput } from "@/components/product/console/types";
import { PUT_ON_SALE_COPY } from "./draft-copy";
import { missingNow, saleItemStep } from "./draft-payload";
import { ITEM_FIELD } from "./useDraftForm";
import { PRODUCT_STEPS, type ProductStepKey } from "./product-steps";

/** One line: what is still open, the step it lives on, and how to take the person to its field. */
export interface OpenItem {
  key: string;
  label: string;
  step: ProductStepKey;
  /** The form field to focus on arrival. */
  field: string;
}

/** Facts and measures sit under their own form names. */
export const fieldOfQuestion = (question: ListingQuestion) => `${question.answer === "measure" ? "measurements" : "facts"}.${question.key}`;

export const openItemOf = (question: ListingQuestion): OpenItem => ({ key: question.key, label: question.label, step: question.step, field: fieldOfQuestion(question) });

/** With no category its questions are unknown: what Put on sale still lacks stands in (ux.md W4 Partial, the minimum's open items). */
export const minimumItems = (values: ProductFormInput, stockRecorded: boolean): OpenItem[] =>
  missingNow(values, stockRecorded).map((item) => ({ key: item, label: PUT_ON_SALE_COPY.item[item], step: saleItemStep(item), field: ITEM_FIELD[item] }));

/**
 * "Buyers will want to know" (ux.md W4): up to three of what readiness still asks, each opening its step at its field.
 * With no category the minimum's open items stand in, with the line that says what a category unlocks. On Review there
 * is no cap, so "+{n} more on Review" has somewhere to go. Advice only, never a gate (ADR-0053).
 */
export function BuyersWillAsk({
  items,
  pickCategory,
  capped,
  onOpen,
}: {
  items: OpenItem[];
  pickCategory: boolean;
  capped: boolean;
  onOpen: (item: OpenItem) => void;
}) {
  if (items.length === 0 && !pickCategory) return null;
  const shown = capped ? items.slice(0, QUESTIONS_SHOWN) : items;
  const more = items.length - shown.length;
  return (
    <section aria-labelledby="buyers-ask-heading" className="space-y-2">
      <h3 id="buyers-ask-heading" className="text-label font-medium text-foreground">
        {BUYERS_ASK_COPY.heading}
      </h3>
      <ul className="space-y-2">
        {shown.map((item) => (
          <li key={item.key}>
            <Button type="button" variant="outline" size="sm" className="h-auto min-h-10 w-full justify-start whitespace-normal py-2 text-left" onClick={() => onOpen(item)}>
              {BUYERS_ASK_COPY.item(item.label, PRODUCT_STEPS.find((step) => step.key === item.step)?.label ?? item.step)}
            </Button>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="text-caption text-muted-foreground">{BUYERS_ASK_COPY.more(more)}</p>}
      {pickCategory && <p className="text-small text-muted-foreground">{BUYERS_ASK_COPY.pickCategory}</p>}
    </section>
  );
}

/** The open items W4 lists: the type's questions once a category is chosen, else the minimum's (ux.md W4 Partial). */
export function buyersItems(assist: { questions: ListingQuestion[] }, categoryId: string | undefined, values: ProductFormInput, stockRecorded: boolean): OpenItem[] {
  return categoryId ? assist.questions.map(openItemOf) : minimumItems(values, stockRecorded);
}
