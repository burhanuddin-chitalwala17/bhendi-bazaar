"use client";

import type { ProductFormInput } from "@/components/product/console/types";
import { BuyersWillAsk, buyersItems } from "./BuyersWillAsk";
import { WrittenForYouList } from "./WrittenForYouList";
import { focusAssistField } from "./assist-fields";
import type { AssistFlow } from "./useAssistFlow";
import type { ProductStepKey } from "./product-steps";
import { FIELD_STEP } from "./product-steps";

/**
 * What the assistant adds to Review (ux.md W4, W5): the fields still marked as written for the seller, and every
 * question still open (the What it is step shows three). Both are read from the form on screen, so they are fresh on entry.
 */
export function AssistReview({ assist, categoryId, values, onStep }: { assist: AssistFlow; categoryId: string | undefined; values: ProductFormInput; onStep: (step: ProductStepKey) => void }) {
  return (
    <>
      <WrittenForYouList
        fields={assist.marked}
        onOpen={(field) => {
          onStep(FIELD_STEP[field]);
          focusAssistField(field);
        }}
      />
      {assist.questionsOpen && (
        <BuyersWillAsk
          items={buyersItems(assist, categoryId, values, assist.stockRecorded())}
          pickCategory={!categoryId}
          capped={false}
          onOpen={(item) => {
            onStep(item.step);
            focusAssistField(item.field);
          }}
        />
      )}
    </>
  );
}
