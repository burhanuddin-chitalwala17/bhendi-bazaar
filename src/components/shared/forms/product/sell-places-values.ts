import type { ProductFormInput } from "@/components/product/console/types";
import type { SellPlacesPreviewBody } from "@/lib/validation/schemas/sell-places.schema";

/** What "Where it will sell" judges the form on, as it stands (Q12): sent to the preview read, never saved. */
export function sellPlacesValuesOf(values: ProductFormInput): SellPlacesPreviewBody {
  return {
    categoryId: values.categoryId ?? "",
    kind: values.kind ?? null,
    familyId: values.familyId ?? null,
    brandId: values.brandId ?? null,
    facts: Object.fromEntries(Object.entries(values.facts ?? {}).flatMap(([key, value]) => (value === undefined ? [] : [[key, value]]))),
    description: values.description ?? "",
    photos: (values.media ?? []).filter((m) => m.kind === "IMAGE").map((m) => m.ref),
  };
}
