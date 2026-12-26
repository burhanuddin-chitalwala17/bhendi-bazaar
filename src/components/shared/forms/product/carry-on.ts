import type { ProductFormInput } from "@/components/product/console/types";
import { DRAFT_FORM_FIELDS, draftPayload } from "./draft-payload";

/** Where the pre-release create form kept an unsaved new product on this device (product-form D9). */
export const CREATION_DRAFT_KEY = "product-creation-form-draft";

/** One kept product per shop per device (ux.md S8): a shop's own key, so another shop on the same phone never sees it. */
export const creationDraftKey = (orgId: string) => `${CREATION_DRAFT_KEY}:${orgId}`;

export type KeptProduct =
  | { kind: "none" }
  | { kind: "unreadable" }
  | { kind: "found"; body: Record<string, unknown>; photosLost: boolean };

/** A photograph the device never uploaded has no address a draft can hold. */
const uploaded = (ref: unknown) => typeof ref === "string" && ref !== "" && !/^(blob|data):/.test(ref);

/**
 * A device copy as a draft's create body (listing-drafts R17, ux.md S8): only what the shop typed, through the form's
 * own payload rule, so an untouched 0 is never a price. A copy holding nothing a draft would keep is `none` — the
 * create refuses an empty body (A10) — and a copy that cannot be parsed is `unreadable`.
 */
export function readKeptProduct(raw: string | null): KeptProduct {
  if (!raw) return { kind: "none" };
  let values: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { kind: "unreadable" };
    const envelope = parsed as { values?: unknown };
    values = (envelope.values && typeof envelope.values === "object" ? envelope.values : parsed) as Record<string, unknown>;
  } catch {
    return { kind: "unreadable" };
  }
  const media = Array.isArray(values.media) ? (values.media as Array<{ ref?: unknown }>) : [];
  const kept = media.filter((item) => uploaded(item?.ref));
  const photosLost = kept.length < media.length;
  const fields = DRAFT_FORM_FIELDS.filter((field) => field in values && field !== "stockLocations" && field !== "salePrice");
  const body = draftPayload({ ...values, media: kept } as unknown as ProductFormInput, fields, { stockTouched: false });
  const holds = (value: unknown) =>
    value !== null && value !== undefined && value !== "" && !(Array.isArray(value) && value.length === 0) && !(typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 0);
  // Only a typed value counts: a closed set of defaults the form always carries is not "a product you were making".
  const typed = ["name", "description", "price", "categoryId", "weight", "sku", "media"].some((field) => holds(body[field]));
  return typed ? { kind: "found", body, photosLost } : { kind: "none" };
}
