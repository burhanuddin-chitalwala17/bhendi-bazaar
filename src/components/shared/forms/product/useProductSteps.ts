"use client";

import { useCallback, useMemo, useState } from "react";
import type { FieldErrors } from "react-hook-form";
import { PRODUCT_STEPS, listProblems, type ProductStepKey } from "./product-steps";

/**
 * Which step of a new product is open, and which have been left (product-form D1). "Next" never
 * validates; only the save does, and a failed save opens the first step with a problem (Q5).
 */
export function useProductSteps(initial: ProductStepKey = "photos") {
  const [hidden, setHidden] = useState<readonly ProductStepKey[]>([]);
  const [current, setCurrent] = useState<ProductStepKey>(initial);
  const [visited, setVisited] = useState<ReadonlySet<ProductStepKey>>(() => new Set());

  const goTo = useCallback((step: ProductStepKey) => {
    setCurrent((leaving) => {
      setVisited((seen) => new Set(seen).add(leaving));
      return step;
    });
    if (typeof window !== "undefined") window.scrollTo?.({ top: 0 });
  }, []);

  // A step with nothing to ask (Details for a category with no product type) is not in the list at all.
  const hiddenKey = hidden.join(",");
  if (hidden.includes(current)) setCurrent("what");
  const visible = useMemo(() => PRODUCT_STEPS.filter((step) => !hiddenKey.split(",").includes(step.key)), [hiddenKey]);
  const index = visible.findIndex((step) => step.key === current);
  const next = useCallback(() => {
    const following = visible[index + 1];
    if (following) goTo(following.key);
  }, [goTo, index, visible]);
  const back = useCallback(() => {
    const previous = visible[index - 1];
    if (previous) goTo(previous.key);
  }, [goTo, index, visible]);

  /** Opens the first step holding an error; returns it, or null when there is none. */
  const showFirstError = useCallback(
    (errors: FieldErrors) => {
      const step = listProblems(errors).find((problem) => visible.some((shown) => shown.key === problem.step))?.step;
      if (!step) return null;
      goTo(step);
      // The field was hidden when the form tried to focus it; focus it once its step shows (Q5).
      if (typeof window !== "undefined") {
        requestAnimationFrame(() =>
          document.querySelector<HTMLElement>('form section:not([hidden]) [aria-invalid="true"]')?.focus(),
        );
      }
      return step;
    },
    [goTo, visible],
  );

  /** A fresh product: the first step, no ticks. */
  const reset = useCallback(() => {
    setCurrent("photos");
    setVisited(new Set());
  }, []);

  return { current, index, visible, setHidden, visited, goTo, next, back, reset, showFirstError, isFirst: index === 0, isReview: current === "review" };
}
