import { productsService } from "@server/catalog/admin.product.service";
import type { ProductEditor } from "@server/catalog/product.repository";
import { productLookupRepository } from "@server/catalog/product-lookup.repository";
import type { ProductFlag } from "@server/catalog/product.flags";
import { ARCHIVED_REFUSAL } from "@server/catalog/product-team";
import type { ProductChange, ProductChangeBasis } from "@server/catalog/product-change.types";
import type { ProductDraftSave } from "@server/catalog/product-draft.types";
import { pricingForForm } from "@server/catalog/product-pricing.types";
import type { ProductFormInput } from "@server/catalog/admin.product.types";
import { ownValues } from "@server/listing/fill-facts";
import type { Origin } from "@server/listing/listing-facts";
import { promotionService } from "@server/promotions/promotion.service";
import { ConflictError, NotFoundError } from "@server/shared/domain-error";
import { paiseToRupees, rupeesToPaise } from "@server/shared/money";

/** The chat's one way to change a product's own fields (listing-chat D3): the draft save or today's on-sale save, whichever the product is on. */
export const productChangeService = {
  /**
   * The product as one change needs it (listing-chat D3): this shop's own, a draft or on sale, with its answers, stock, gallery
   * and the markdown it runs. Another shop's is not found.
   */
  async changeBasis(id: string, orgId: string): Promise<ProductChangeBasis> {
    const p = await productLookupRepository.getProductById(id);
    if (!p || p.org.id !== orgId) throw new NotFoundError("Product not found");
    const onSale = p.putOnSaleAt !== null;
    return {
      id: p.id, orgId, onSale, archived: Boolean(p.archivedAt), version: p.version,
      name: p.name, description: p.description, keyFeatures: p.keyFeatures, categoryId: p.categoryId,
      productType: p.productType, kind: p.kind, price: p.price, mrpPaise: p.mrpPaise,
      markdownPaise: onSale ? await promotionService.productMarkdownPaise(id) : null,
      weight: p.weight, facts: p.facts, measurements: p.measurements,
      stock: p.stockLocations.map((row) => ({ orgAddressId: row.orgAddressId, quantity: row.quantity })),
      tags: p.tags, flags: p.flags as ProductFlag[],
      media: p.media.map((m) => ({ kind: m.kind, ref: m.ref, description: m.description ?? undefined, isThumbnail: m.isThumbnail, slot: m.slot ?? null })),
      sku: p.sku, barcode: p.barcode, currency: p.currency, lowStockThreshold: p.lowStockThreshold, familyId: p.familyId, brandId: p.brandId,
    };
  },

  /**
   * One change of the product's own fields, as the chat's sets and undo make it (listing-chat D3, D7). A draft goes through the
   * draft save, a product on sale through today's whole-form save, each a compare-and-set on `seenVersion`; stock on a product
   * on sale is compared row by row (Invariant 6). What is not named is left as it stands.
   */
  async saveChange(basis: ProductChangeBasis, change: ProductChange, editor: ProductEditor): Promise<{ version: number }> {
    if (basis.archived) throw new ConflictError(ARCHIVED_REFUSAL);
    const own = ownValues(basis.facts);
    const ownMeasures = ownValues(basis.measurements);
    const merged = <T extends string | number | boolean>(held: Record<string, T>, patch: Record<string, T | null> | undefined) => {
      const out: Record<string, T> = { ...held };
      for (const [key, value] of Object.entries(patch ?? {})) {
        if (value === null) delete out[key];
        else out[key] = value;
      }
      return out;
    };
    // A category change fills every answer again, so the product's own answers travel with it or the fill would drop them.
    const answering = change.facts !== undefined || change.measurements !== undefined || change.fields?.categoryId !== undefined;
    const facts = merged(own.values, change.facts);
    const measurements = merged(ownMeasures.values as Record<string, number>, change.measurements);
    // What stays as it was keeps its origin; a changed answer takes the one the caller decided, else it is the product's own.
    const origins: Partial<Record<string, Origin>> = { ...own.origins, ...ownMeasures.origins };
    for (const key of [...Object.keys(change.facts ?? {}), ...Object.keys(change.measurements ?? {})]) delete origins[key];
    Object.assign(origins, change.answerOrigins);

    if (!basis.onSale) {
      const rows = change.stock && [...basis.stock.filter((r) => !change.stock!.some((c) => c.orgAddressId === r.orgAddressId)), ...change.stock.flatMap(({ orgAddressId, quantity }) => (quantity === null ? [] : [{ orgAddressId, quantity }]))];
      const input: ProductDraftSave = {
        seenVersion: change.seenVersion,
        ...change.fields,
        ...(change.price !== undefined ? { price: change.price } : {}),
        ...(change.mrp !== undefined ? { mrp: change.mrp } : {}),
        ...(change.weightKg !== undefined ? { weight: change.weightKg } : {}),
        ...(rows ? { stockLocations: rows } : {}),
        ...(answering ? { facts, measurements } : {}),
      };
      const saved = await productsService.saveDraft(basis.id, basis.orgId, input, editor, origins);
      return { version: saved.version };
    }

    // On sale a price is always held. MRP and what buyers pay are the form's two figures; naming neither sends them as shown, which writes nothing.
    const shown = pricingForForm({ price: basis.price as number, mrpPaise: basis.mrpPaise, markdownPaise: basis.markdownPaise });
    const selling = change.price != null ? rupeesToPaise(change.price) : (shown.sale ?? shown.mrp);
    const mrp = Math.max(change.mrp != null ? rupeesToPaise(change.mrp) : shown.mrp, selling);
    const form: ProductFormInput & { seenVersion: number } = {
      seenVersion: change.seenVersion,
      name: change.fields?.name ?? basis.name ?? "",
      description: change.fields?.description ?? basis.description ?? "",
      price: paiseToRupees(mrp),
      salePrice: selling < mrp ? paiseToRupees(selling) : undefined,
      currency: basis.currency,
      orgId: basis.orgId,
      categoryId: change.fields?.categoryId ?? basis.categoryId ?? "",
      tags: basis.tags,
      flags: basis.flags,
      media: basis.media,
      stockLocations: (change.stock ?? []).map(({ orgAddressId, quantity, seenQuantity }) => ({ orgAddressId, quantity: quantity ?? 0, seenQuantity })),
      sku: basis.sku ?? undefined,
      barcode: basis.barcode ?? undefined,
      keyFeatures: change.fields?.keyFeatures ?? basis.keyFeatures,
      lowStockThreshold: basis.lowStockThreshold,
      weight: change.weightKg ?? basis.weight ?? 0,
      kind: basis.kind,
      familyId: basis.familyId,
      brandId: basis.brandId,
      facts,
      measurements,
    };
    const saved = await productsService.updateProduct(basis.id, form, editor, origins);
    return { version: saved.version };
  }
};
