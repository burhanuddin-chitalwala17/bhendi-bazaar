"use client";

import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
import { PRODUCT_STEPS_FORM_COPY } from "./product-copy";
import type { ProductStepKey, StepStatus } from "./product-steps";

/**
 * The section tabs of the product form, pinned under the page bar on every form factor. One strip for
 * a new product and for an edit, so the two cannot drift. A dot means something is missing; a tick,
 * that the schema finds nothing wrong in the section.
 */
export function StepTabs({
  steps,
  current,
  marks,
  onSelect,
}: {
  steps: ReadonlyArray<{ key: ProductStepKey; label: string }>;
  current: ProductStepKey;
  marks: Partial<Record<ProductStepKey, StepStatus>>;
  onSelect: (step: ProductStepKey) => void;
}) {
  return (
    <nav
      aria-label={PRODUCT_STEPS_FORM_COPY.steps}
      role="tablist"
      className="no-scrollbar sticky top-pagebar z-20 -mx-4 flex overflow-x-auto border-b border-border bg-background px-4 md:-mx-8 md:px-8"
    >
      {steps.map((step) => {
        const mark = marks[step.key];
        return (
          <Button
            key={step.key}
            type="button"
            role="tab"
            variant="tab"
            size="tab"
            aria-selected={step.key === current}
            onClick={() => onSelect(step.key)}
            className="shrink-0"
          >
            {step.label}
            {mark === "ok" && <Icon name="success" size="sm" tone="success" label={PRODUCT_STEPS_FORM_COPY.stepDone} />}
            {mark === "todo" && <span className="size-2 rounded-full bg-warning" role="img" aria-label={PRODUCT_STEPS_FORM_COPY.stepPending} />}
          </Button>
        );
      })}
    </nav>
  );
}
