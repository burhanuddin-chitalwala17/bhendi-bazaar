import type { FieldErrors } from "react-hook-form";
import { PRODUCT_FORM_FIELDS } from "@/lib/validation/schemas/product.schema";
import { PRODUCT_STEP_COPY } from "@/components/shared/forms/product/product-copy";
export { FIELD_LABEL } from "@/components/shared/forms/product/product-copy";

/** The steps of a new product, in order (product-form Q2, Q20). `more` holds every optional field. */
export const PRODUCT_STEPS = [
  { key: "photos", label: PRODUCT_STEP_COPY.photos },
  { key: "what", label: PRODUCT_STEP_COPY.what },
  { key: "price", label: PRODUCT_STEP_COPY.price },
  { key: "details", label: PRODUCT_STEP_COPY.details },
  { key: "more", label: PRODUCT_STEP_COPY.more },
  { key: "review", label: PRODUCT_STEP_COPY.review },
] as const;

export type ProductStepKey = (typeof PRODUCT_STEPS)[number]["key"];
type FormField = (typeof PRODUCT_FORM_FIELDS)[number];

/**
 * Which step holds each field (TRD D1). Typed over the schema's own field list, so a field added
 * to the schema without a step is a compile error, not an error the shop cannot find.
 */
export const FIELD_STEP: Record<FormField, Exclude<ProductStepKey, "review">> = {
  media: "photos",
  name: "what",
  description: "what",
  categoryId: "what",
  tags: "more",
  flags: "more",
  familyId: "more",
  price: "price",
  salePrice: "price",
  currency: "price",
  orgId: "price",
  stockLocations: "price",
  weight: "price",
  sku: "more",
  mrp: "price",
  barcode: "more",
  keyFeatures: "what",
  lowStockThreshold: "more",
  kind: "details",
  brandId: "more",
  facts: "details",
  measurements: "details",
  sizes: "details",
  colors: "details",
};

/** Every optional field, gathered in the one "More options" step. */
export const MORE_OPTIONS_FIELDS = ["brandId", "sku", "barcode", "lowStockThreshold", "tags", "flags", "familyId"] as const;

const META = new Set(["message", "type", "ref", "types"]);

/** One problem the shop must fix: where it sits, what it says, and which step holds it. */
export interface ProductProblem {
  path: string;
  message: string;
  step: ProductStepKey;
}

function collect(error: unknown, path: string, step: ProductStepKey, out: ProductProblem[]) {
  if (!error || typeof error !== "object") return;
  const record = error as Record<string, unknown>;
  if (typeof record.message === "string" && record.message) out.push({ path, message: record.message, step });
  for (const [key, value] of Object.entries(record)) {
    // `root` is an array's own rule (the gallery's cover); it belongs to the array's field.
    if (!META.has(key)) collect(value, key === "root" ? path : `${path}.${key}`, step, out);
  }
}

/** Every problem in the form, in step order, nested rows and facts included (D2). */
export function listProblems(errors: FieldErrors): ProductProblem[] {
  const out: ProductProblem[] = [];
  for (const [field, error] of Object.entries(errors)) {
    collect(error, field, FIELD_STEP[field as FormField] ?? "review", out);
  }
  const order = PRODUCT_STEPS.map((step) => step.key);
  return out.sort((a, b) => order.indexOf(a.step) - order.indexOf(b.step));
}

/** How many problems each step holds, read through the one map. */
export function errorCountsByStep(errors: FieldErrors, shown?: readonly ProductStepKey[]): Record<ProductStepKey, number> {
  const counts: Record<ProductStepKey, number> = { photos: 0, what: 0, price: 0, details: 0, more: 0, review: 0 };
  // A step that is not shown (Details for an untyped category) is never a place an error can sit.
  for (const problem of listProblems(errors)) if (!shown || shown.includes(problem.step)) counts[problem.step] += 1;
  return counts;
}

/** The first step, in order, that holds a problem; null when there is none. */
export function firstStepWithError(errors: FieldErrors): ProductStepKey | null {
  return listProblems(errors)[0]?.step ?? null;
}

/** "1 thing to fix" / "2 things to fix" (ux.md copy deck). */
export function thingsToFix(count: number): string {
  return PRODUCT_STEP_COPY.thingsToFix(count);
}


/** The form's own fields among some top-level keys, in schema order (a dirty map, a set of re-applied fields). */
export function formFieldsIn(keys: Iterable<string>): FormField[] {
  const present = new Set(keys);
  return PRODUCT_FORM_FIELDS.filter((field) => present.has(field));
}

/** The steps holding these fields, in step order, each once. */
export function stepsOf(fields: readonly FormField[]): Exclude<ProductStepKey, "review">[] {
  const held = new Set(fields.map((field) => FIELD_STEP[field]));
  return PRODUCT_STEPS.map((step) => step.key).filter((key): key is Exclude<ProductStepKey, "review"> => held.has(key as never));
}

/** PRODUCT_STEP_COPY.price, "Price & stock and Details", "Photos and video, Price & stock and Details". */
export function joinWords(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** The leave sheet's body (ux copy deck): which sections hold the changes that would be lost. */
export function leaveBody(steps: readonly ProductStepKey[]): string {
  const labels = steps.map((key) => PRODUCT_STEPS.find((step) => step.key === key)?.label ?? key);
  return `Your changes to ${labels.length ? joinWords(labels) : "this product"} will be lost.`;
}

/** `todo` = left or touched with something still wrong; `ok` = left and valid; `none` = never opened. */
export type StepStatus = "none" | "todo" | "ok";

/**
 * What each step shows beside its name. A step is ticked only when the schema finds nothing wrong
 * in its own fields; leaving it proves nothing. Review is a summary, so it never carries a mark.
 */
export function stepStatuses(
  issues: readonly { path: string; step: ProductStepKey }[],
  visited: ReadonlySet<ProductStepKey>,
  current: ProductStepKey,
): Record<ProductStepKey, StepStatus> {
  const bad = new Set(issues.map((issue) => issue.step));
  const status = {} as Record<ProductStepKey, StepStatus>;
  for (const { key } of PRODUCT_STEPS) {
    const opened = visited.has(key) || key === current;
    status[key] = key === "review" || key === "more" || !opened || (key === current && !visited.has(key)) ? "none" : bad.has(key) ? "todo" : "ok";
  }
  return status;
}

/**
 * The store-required measurements of the chosen type that still have no answer. Advisory: the schema
 * does not enforce them, so this only drives the Details mark and never blocks Next or the save.
 */
export function unansweredRequired(
  type: { measures: ReadonlyArray<{ key: string; required: boolean }> } | null,
  measurements: Record<string, unknown> | undefined,
): string[] {
  if (!type) return [];
  return type.measures
    .filter((measure) => measure.required)
    .map((measure) => measure.key)
    .filter((key) => {
      const value = measurements?.[key];
      return value === undefined || value === null || value === "" || (typeof value === "number" && !Number.isFinite(value));
    });
}

/** The form's own fields held by one step, for validating it the moment it is left. */
export function fieldsOfStep(step: ProductStepKey): FormField[] {
  return PRODUCT_FORM_FIELDS.filter((field) => FIELD_STEP[field] === step);
}

/**
 * What the footer says about the step on screen: the one thing left, how many are left, or that it
 * is fine. Review counts every visible step; More options is never required.
 */
export function stepLine(
  step: ProductStepKey,
  problems: readonly ProductProblem[],
  visible: readonly ProductStepKey[],
): string {
  if (step === "more") return PRODUCT_STEP_COPY.lineOptional;
  const mine = step === "review" ? problems.filter((p) => visible.includes(p.step)) : problems.filter((p) => p.step === step);
  if (mine.length === 0) return step === "review" ? PRODUCT_STEP_COPY.lineAllSet : PRODUCT_STEP_COPY.lineLooksGood;
  if (step === "review") return PRODUCT_STEP_COPY.thingsToFix(mine.length);
  // A field's own message is already inline; the footer repeats only what has no inline home (photos).
  const onlyMedia = mine.length === 1 && mine[0].path.split(".")[0] === "media";
  return onlyMedia ? mine[0].message : PRODUCT_STEP_COPY.thingsLeftHere(mine.length);
}

/**
 * An empty gallery breaks three media rules at once (at least one, at least one photograph, one
 * cover), which the shop reads as one thing. Say it once, in the words the Photos tab uses.
 */
export function collapseMedia(problems: ProductProblem[], mediaCount: number): ProductProblem[] {
  if (mediaCount > 0) return problems;
  const rest = problems.filter((p) => p.path.split(".")[0] !== "media");
  const first = problems.find((p) => p.path.split(".")[0] === "media");
  return first ? [{ ...first, message: PRODUCT_STEP_COPY.photoRequired }, ...rest] : problems;
}

/**
 * The tab a link asks for (`?section=more#field-brandId`), when it names one the form has. A link that
 * still says `details` for a field that now lives elsewhere (the brand, under More options) lands on the
 * tab that holds the field.
 */
export function sectionFromLink(search: string, hash: string): ProductStepKey | null {
  const asked = new URLSearchParams(search).get("section");
  if (!PRODUCT_STEPS.some((step) => step.key === asked && step.key !== "review")) return null;
  const holder = FIELD_STEP[hash.replace(/^#(field-)?/, "") as FormField];
  return asked === "details" && holder && holder !== "details" ? holder : (asked as ProductStepKey);
}
