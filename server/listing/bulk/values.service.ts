import { productsService } from "@server/catalog/admin.product.service";
import { orgAddressService } from "@server/catalog/org.address.service";
import { productService } from "@server/catalog/product.service";
import { DomainError, NotFoundError } from "@server/shared/domain-error";
import { rupeesToPaise } from "@server/shared/money";
import { batchRepository } from "./batch.repository";
import { isUnusualPrice } from "./price-sense";
import { refusalOf, refused, selectedFrom } from "./selection";
import {
  BATCH_MESSAGE, PRODUCT_REFUSAL, VALUE_FIELD,
  type ProductOutcomeDTO, type ValueField, type ValuesResult,
} from "./batch.types";

/**
 * One number for a ticked selection (bulk-photo-drop D8, R8, Q9, Q15): price, MRP, packed weight or stock, written only after
 * the device's read-back was confirmed, never suggested, and never putting anything on sale (A7). Each product is its own
 * draft save against the version the device saw.
 */

export interface ValuesInput {
  field: ValueField;
  amount: number;
  confirmUnusual?: boolean;
  locationId?: string;
  products: ReadonlyArray<{ productId: string; seenVersion: number }>;
  activeSeconds?: number;
}

/** The location a stock count is for: the one named, or the shop's only one; several and none named is asked (B6 "Where are they kept?"). */
async function locationFor(orgId: string, chosen: string | undefined): Promise<string> {
  const active = (await orgAddressService.listLocations(orgId)).filter((l) => l.isActive);
  if (active.length === 0) throw new DomainError(BATCH_MESSAGE.NO_LOCATION, { field: "locationId" });
  if (chosen) {
    if (!active.some((l) => l.id === chosen)) throw new DomainError(BATCH_MESSAGE.CHOOSE_LOCATION, { field: "locationId" });
    return chosen;
  }
  if (active.length > 1) throw new DomainError(BATCH_MESSAGE.CHOOSE_LOCATION, { field: "locationId" });
  return active[0]!.id;
}

export const valuesService = {
  async set(orgId: string, userId: string, batchId: string, input: ValuesInput): Promise<ValuesResult> {
    const basis = await selectedFrom(orgId, batchId, input.products.map((p) => p.productId));

    if (input.field === VALUE_FIELD.PRICE && !input.confirmUnusual) {
      const paise = rupeesToPaise(input.amount);
      const categoryIds = [...basis.values()].flatMap((p) => (p.categoryId ? [p.categoryId] : []));
      const ranges = await productService.priceRanges(categoryIds);
      const odd = [...basis.values()].find((p) => !p.onSale && isUnusualPrice(paise, p.categoryId ? ranges.get(p.categoryId) : null));
      if (odd) return { status: "unusual", field: input.field, category: odd.categoryId ? (ranges.get(odd.categoryId)?.name ?? null) : null };
    }
    const location = input.field === VALUE_FIELD.STOCK ? await locationFor(orgId, input.locationId) : null;

    const outcomes: ProductOutcomeDTO[] = [];
    let applied = 0;
    for (const chosen of input.products) {
      const product = basis.get(chosen.productId);
      if (!product) { outcomes.push(refused(chosen.productId, null, PRODUCT_REFUSAL.GONE)); continue; }
      // A product on sale is the shop's to change on its own page, never from here.
      if (product.onSale) { outcomes.push(refused(product.id, product.name, PRODUCT_REFUSAL.CHANGED)); continue; }
      try {
        const saved = await productsService.saveDraft(product.id, orgId, { seenVersion: chosen.seenVersion, ...fieldOf(input, location, product.stock) }, { userId, team: false });
        applied += 1;
        outcomes.push({ productId: product.id, name: product.name, status: "applied", version: saved.version });
      } catch (error) {
        outcomes.push(refused(product.id, product.name, refusalOf(error, "values")));
      }
    }
    const version = await batchRepository.touch(orgId, batchId, input.activeSeconds);
    if (version === null) throw new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
    return { status: "done", field: input.field, applied, products: outcomes, version };
  },
};

/** The one field of the draft save this value sets. Stock replaces the chosen location's row and keeps the draft's others. */
function fieldOf(input: ValuesInput, location: string | null, held: ReadonlyArray<{ orgAddressId: string; quantity: number }>) {
  switch (input.field) {
    case VALUE_FIELD.PRICE: return { price: input.amount };
    case VALUE_FIELD.MRP: return { mrp: input.amount };
    case VALUE_FIELD.WEIGHT: return { weight: input.amount };
    case VALUE_FIELD.STOCK: return { stockLocations: [...held.filter((row) => row.orgAddressId !== location), { orgAddressId: location!, quantity: input.amount }] };
  }
}
