import type { ProductFormInput } from "@/components/product/console/types";
import type { ProductTypeRecord } from "@server/listing/product-type.types";
import { DRAFT_STEPS, SALE_ITEM, type DraftStep, type SaleItem } from "@server/catalog/product-draft.types";
import { saleMinimum } from "@server/catalog/product.sale-minimum";
import { keepAsked } from "./category-change";

/**
 * What the form says to a draft (listing-drafts D10, D15, R4): only the fields that changed, and a number the
 * shop never entered as `null`, never as the form's own 0 — a draft's price and weight are never defaulted (A3).
 * Pure, so the hook that sends it and the tests read one rule.
 */

/** The form's fields a draft takes; the rest of the body (`orgId`, `reason`, the retired sizes) is never sent. */
export const DRAFT_FORM_FIELDS = [
  "name", "description", "price", "salePrice", "currency", "categoryId", "tags", "flags", "media", "weight",
  "stockLocations", "sku", "mrp", "barcode", "keyFeatures", "lowStockThreshold", "kind", "familyId", "brandId", "facts", "measurements",
] as const satisfies ReadonlyArray<keyof ProductFormInput>;
export type DraftFormField = (typeof DRAFT_FORM_FIELDS)[number];

const isField = (field: string): field is DraftFormField => (DRAFT_FORM_FIELDS as readonly string[]).includes(field);

/** A number the shop typed, else null: a blank box is NaN and an untouched one is the form's 0. */
const entered = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null);

interface PayloadContext {
  /** Stock is sent only once the shop has touched it: the form's untouched zero is not a recorded row (R4, A5). */
  stockTouched: boolean;
  /** The category's questions, so an answer the shop moved away from is not sent (D5); absent means send as typed. */
  productType?: ProductTypeRecord | null;
}

/** The body of a draft create or save for these fields, from the form's current values. */
export function draftPayload(values: ProductFormInput, fields: readonly string[], context: PayloadContext): Record<string, unknown> {
  const asked = context.productType === undefined ? values : keepAsked(values, context.productType);
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    if (!isField(field)) continue;
    switch (field) {
      case "price":
      case "weight":
        out[field] = entered(values[field]);
        break;
      case "mrp":
        out.mrp = entered(values.mrp);
        break;
      case "salePrice": {
        // Never stored by a draft: it is judged for the field's own reason and sent again at Put on sale (Q32).
        const sale = entered(values.salePrice);
        if (sale !== null) out.salePrice = sale;
        break;
      }
      case "lowStockThreshold": {
        const threshold = values.lowStockThreshold;
        if (typeof threshold === "number" && Number.isFinite(threshold) && threshold >= 0) out.lowStockThreshold = threshold;
        break;
      }
      case "categoryId":
        out.categoryId = values.categoryId ? values.categoryId : null;
        break;
      case "stockLocations":
        if (context.stockTouched) out.stockLocations = (values.stockLocations ?? []).map(({ orgAddressId, quantity }) => ({ orgAddressId, quantity: Number(quantity) || 0 }));
        break;
      case "kind":
      case "facts":
      case "measurements":
        out[field] = asked[field];
        break;
      default:
        out[field] = values[field];
    }
  }
  return out;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** A value as `changedFields` remembers a refusal of it. */
export const marked = (value: unknown) => JSON.stringify(value);

/**
 * What the form holds that the server has not taken, as a draft body: compared in the payload's own shape, so a price
 * box cleared before anything was typed is no change and makes no draft (A10). A field refused with this very value
 * waits until the shop edits it again, so the rest can be sent at once without it (R15).
 */
export function changedFields(
  values: ProductFormInput,
  taken: Record<string, unknown>,
  refused: ReadonlyMap<string, string>,
  context: PayloadContext,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of DRAFT_FORM_FIELDS) {
    const now = draftPayload(values, [field], context);
    if (!(field in now)) continue;
    if (same(now[field], taken[field]) || refused.get(field) === marked(now[field])) continue;
    out[field] = now[field];
  }
  return out;
}

/** Every field as the server holds it for the values the form opened with: what a change is measured against. */
export const baseline = (values: ProductFormInput, context: PayloadContext): Record<string, unknown> => draftPayload(values, DRAFT_FORM_FIELDS, context);

/** A queued payload value back as the form holds it: an unentered number is the form's own 0, no category is "". */
export function formValue(field: string, value: unknown): unknown {
  if (value === null) return field === "mrp" || field === "kind" || field === "familyId" || field === "brandId" ? null : field === "categoryId" ? "" : 0;
  return value;
}

const STEP_OF_ITEM: Record<SaleItem, DraftStep> = {
  [SALE_ITEM.PHOTO]: "photos",
  [SALE_ITEM.NAME]: "what",
  [SALE_ITEM.CATEGORY]: "what",
  [SALE_ITEM.DESCRIPTION]: "what",
  [SALE_ITEM.PRICE]: "price",
  [SALE_ITEM.STOCK]: "price",
  [SALE_ITEM.WEIGHT]: "price",
};

/** The step that holds a missing item (ux.md S3). */
export const saleItemStep = (item: SaleItem): DraftStep => STEP_OF_ITEM[item];

/** What Put on sale would still lack, from the form as it stands; the server's `saleMinimum` is the rule. */
export function missingNow(values: ProductFormInput, stockRecorded: boolean): SaleItem[] {
  const photo = (values.media ?? []).some((item) => item.kind === "IMAGE");
  return saleMinimum(
    {
      thumbnail: photo ? "x" : null,
      name: values.name ?? null,
      categoryId: values.categoryId ? values.categoryId : null,
      price: entered(values.price),
      weight: entered(values.weight),
      description: values.description ?? null,
    },
    stockRecorded ? 1 : 0,
  );
}

/** Where a draft opens: the step last left, else the first step holding something missing, else the first (Q15). */
export function openingStep(draftStep: string | null | undefined, missing: readonly SaleItem[]): DraftStep {
  const left = DRAFT_STEPS.find((step) => step === draftStep);
  if (left) return left;
  const wanted = new Set(missing.map(saleItemStep));
  return DRAFT_STEPS.find((step) => wanted.has(step)) ?? "photos";
}
