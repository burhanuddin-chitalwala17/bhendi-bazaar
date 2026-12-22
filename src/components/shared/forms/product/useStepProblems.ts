"use client";

import { useDeferredValue, useEffect, useMemo, useRef } from "react";
import type { FieldErrors } from "react-hook-form";
import { productFormSchema } from "@/lib/validation/schemas/product.schema";
import type { ProductFormInput } from "@/components/product/console/types";
import type { ProductTypeRecord } from "@server/listing/product-type.types";
import type { useServerForm } from "@/hooks/core/useServerForm";
import { keepAsked } from "./category-change";
import type { useProductSteps } from "./useProductSteps";
import {
  FIELD_STEP,
  PRODUCT_STEPS,
  collapseMedia,
  errorCountsByStep,
  fieldsOfStep,
  listProblems,
  stepStatuses,
  unansweredRequired,
  type ProductProblem,
  type ProductStepKey,
} from "./product-steps";

type Form = ReturnType<typeof useServerForm<ProductFormInput>>;
type Steps = ReturnType<typeof useProductSteps>;

/** Problems from the unsaved values and from the last save, one line each (Review, R3). */
function useProblems(form: Form, errors: FieldErrors<ProductFormInput>, productType: ProductTypeRecord | null): ProductProblem[] {
  // Parsed as the save parses it: an answer the chosen type does not ask is no problem (D5).
  const live = keepAsked(form.getValues(), productType);
  // Deferred: the parse may lag a keystroke, but typing never waits on it (low-end phones).
  const values = useDeferredValue(live);
  return useMemo(() => {
    const parsed = productFormSchema.safeParse(values);
    const fromValues: ProductProblem[] = parsed.success
      ? []
      : collapseMedia(
          parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
            step: FIELD_STEP[String(issue.path[0]) as keyof typeof FIELD_STEP] ?? "review",
          })),
          values.media?.length ?? 0,
        );
    // A server refusal (a SKU already used) is not in the schema; it arrives as a field error.
    const seen = new Set(fromValues.map((problem) => `${problem.path}|${problem.message}`));
    const fromSave = listProblems(errors).filter((problem) => !seen.has(`${problem.path}|${problem.message}`));
    const order = PRODUCT_STEPS.map((step) => step.key);
    return [...fromValues, ...fromSave].sort((a, b) => order.indexOf(a.step) - order.indexOf(b.step));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- values is a fresh object each render
  }, [JSON.stringify(values), errors]);
}

/**
 * What the section tabs and the footer say, for a new product and for an edit alike: Details hidden
 * when the category has no product type, a step validated the moment it is left, a left step re-checked
 * as its fields change, and each tab's mark read from the schema (never from having been visited).
 */
export function useStepProblems(form: Form, steps: Steps, productType: ProductTypeRecord | null) {
  const {
    watch,
    trigger,
    formState: { errors },
  } = form;
  const hasDetails = productType !== null;
  const { setHidden } = steps;
  useEffect(() => setHidden(hasDetails ? [] : ["details"]), [hasDetails, setHidden]);

  // Leaving a step validates its own fields, so what is missing shows red on that step (never blocks).
  const validated = useRef<ReadonlySet<ProductStepKey>>(new Set());
  useEffect(() => {
    for (const key of steps.visited) {
      if (validated.current.has(key) || key === "review") continue;
      validated.current = new Set(validated.current).add(key);
      const fields = fieldsOfStep(key);
      if (fields.length) void trigger(fields as never);
    }
  }, [steps.visited, trigger]);
  // Changing a field of a step already left re-checks that step, so fixing it clears the red at once.
  // A nested change reports "facts.colour"; the step is found through its top-level field.
  useEffect(() => {
    const subscription = form.watch((_values, { name }) => {
      if (!name) return;
      const step = FIELD_STEP[name.split(".")[0] as keyof typeof FIELD_STEP];
      if (!step || !validated.current.has(step)) return;
      void trigger(fieldsOfStep(step) as never);
    });
    return () => subscription.unsubscribe();
  }, [form, trigger]);

  const problems = useProblems(form, errors, productType);
  const required = unansweredRequired(productType, watch("measurements") as Record<string, unknown> | undefined);
  const status = stepStatuses(
    [...problems, ...required.map((key) => ({ path: `measurements.${key}`, step: "details" as const }))],
    steps.visited,
    steps.current,
  );
  const shown = steps.visible.map((step) => step.key);
  const counts = errorCountsByStep(errors, shown);
  const errorTotal = Object.values(counts).reduce((sum, n) => sum + n, 0);
  // A save's own errors win over a mark: a step with a refused field is "something missing" until fixed.
  const marks = Object.fromEntries(steps.visible.map((step) => [step.key, counts[step.key] > 0 ? "todo" : status[step.key]])) as Record<ProductStepKey, typeof status[ProductStepKey]>;
  return { problems, status, marks, counts, errorTotal, shown };
}
