// server/services/admin/productService.ts

import type { Prisma } from "@prisma/client";
import { adminProductsRepository, type ProductEditor } from "@server/catalog/product.repository";
import { productLookupRepository } from "@server/catalog/product-lookup.repository";
import { productsRepository } from "@server/catalog/product.read.repository";
import { resolveShotList, unknownSlots } from "@server/catalog/shot-list";
import { productMeasureService } from "@server/listing/product-measure.service";
import { MADE_AS } from "@server/listing/product-measure.types";
import { fillListing } from "@server/listing/listing-fill.service";
import { holdsKind, resolveProductType } from "@server/listing/product-type";
import { productTypeRepository } from "@server/listing/product-type.repository";
import { categoryRepository } from "@server/catalog/category.read.repository";
import {
  ProductCopyOption,
  ProductCopySource,
  ProductFilters,
  ProductFormInput,
  DRAFT_NOT_ARCHIVED,
} from "@server/catalog/admin.product.types";
import { ProductFlag } from "@server/catalog/product.flags";
import { onlyOnSale, toOnSale } from "@server/catalog/product.visibility";
import { ConflictError, NotFoundError } from "@server/shared/domain-error";
import { ARCHIVED_REFUSAL } from "@server/catalog/product-team";
import { paiseToRupees, rupeesToPaise } from "@server/shared/money";
import { ownValues } from "@server/listing/fill-facts";
import type { Origin } from "@server/listing/listing-facts";
import { chatRecordService } from "@server/listing/chat/chat-record.service";
import { CHAT_AUTHOR, CHAT_MESSAGE_KIND } from "@server/listing/chat/chat.types";
import type { ProductChange, ProductChangeBasis } from "@server/catalog/product-change.types";
import { SALE_ITEM } from "@server/catalog/product-draft.types";
import { orgAddressRepository } from "@server/catalog/org.address.repository";
import { DomainError } from "@server/shared/domain-error";
import { promotionService } from "@server/promotions/promotion.service";
import { formPricing, pricingForForm, resolvePricing, type PricingWrite } from "@server/catalog/product-pricing.types";
import { lockedAmong } from "@server/bidding/bidding-lock";
import { askCompleteness } from "@server/listing/completeness.queue";
import { DRAFT_MESSAGE, type DraftSavedDTO, type ProductDraftCreate, type ProductDraftSave, type PutOnSaleInput, type PutOnSaleResult, PUT_ON_SALE_REASON } from "@server/catalog/product-draft.types";
import { copiedFields, hasContent, type DraftWrite } from "@server/catalog/product-draft.shape";
import { suggestionMarksService as marks } from "@server/catalog/suggestion-marks.service";

/**
 * Pure, exported for tests: every submitted stock row must name a location the
 * product's own org owns — otherwise a member of one org could park stock at (and
 * attribute parcels to) another org's address by editing the payload.
 */
export function assertLocationsBelongToOrg(
  rows: Array<{ orgAddressId: string }>,
  orgLocationIds: string[]
): void {
  const owned = new Set(orgLocationIds);
  if (rows.some((row) => !owned.has(row.orgAddressId))) {
    throw new DomainError("One of the chosen pickup locations does not belong to this organisation", {
      field: "stockLocations",
    });
  }
}

/** Who is acting, and for which org. Both come from `resolveOrgScope`, never a body. */
export type ProductActor = { orgId: string; userId: string };

export { describeDeleteBlockers, type DeleteBlockers } from "@server/catalog/delete-blockers";
import { describeDeleteBlockers, type DeleteBlockers } from "@server/catalog/delete-blockers";

/** The origins the chat decided for answers it read or copied; server-only, never a field of any request (listing-chat D5). */
type AnswerOrigins = Readonly<Partial<Record<string, Origin>>>;

export class ProductsService {
  async getProducts(filters: ProductFilters) {
    return await productLookupRepository.getProducts(filters);
  }
  
  async getStats(orgId: string | null) {
    return await productLookupRepository.getStats(orgId);
  }

  /** Home's shelves: on sale, drafts, and the newest draft (listing-drafts D16). */
  async shelfCounts(orgId: string) {
    return await productLookupRepository.shelfCounts(orgId);
  }

  /**
   * Delete, and only for a product no record depends on (ADR-0029 decision 2).
   *
   * Its media, cart lines, wishlist entries and stock rows cascade with it, which is
   * right for a listing created by mistake and right for nothing else. An order line,
   * promotion target or bidding event makes the product permanent, and the refusal
   * names what holds it and points at Archive.
   *
   * It used to archive in that case instead. That degrade existed because Archive had
   * no control of its own, so Delete was the only button in the row; now that Archive
   * is its own action the degrade only made one button do two things, and the label
   * was wrong for whichever one it did.
   *
   * The count decides the message; the foreign keys remain the enforcement, so an
   * order placed between the count and the delete still loses to the constraint and
   * surfaces through the `restricted` branch of `toErrorResponse`.
   */
  async deleteProduct(id: string): Promise<void> {
    const blockers = await productLookupRepository.countDeleteBlockers(id);
    if (!blockers) {
      throw new NotFoundError("Product not found");
    }

    const refusal = describeDeleteBlockers(blockers);
    if (refusal) {
      throw new ConflictError(refusal);
    }

    await adminProductsRepository.deleteProduct(id);
  }

  /**
   * Archive a product, reversibly (product-archive R1).
   *
   * Available for any product, including one never sold — an org curating its shelf
   * should not have to sell something first to be allowed to withdraw it.
   */
  async archiveProduct(id: string, scope: ProductActor) {
    const product = await this.ownedByOrg(id, scope.orgId);
    // Idempotent: archiving something already archived is the state the caller
    // asked for, not a conflict.
    if (product.archivedAt) return product;
    // The database refuses it too (`Product_draft_not_archived`); this says why (listing-drafts D7).
    if ((await productsRepository.notOnSaleAmong([id])).some((row) => row.draft)) {
      throw new ConflictError(DRAFT_NOT_ARCHIVED);
    }

    // A live event is a standing commitment to the people bidding on it (R11).
    // Cancelling it is the org's own separate act, deliberately not chained to this.
    //
    // Checked inside the write, behind the stock lock, because opening an event takes
    // that same lock: asked beforehand, an event could open in the gap between the
    // question and the answer and the product would be archived under live bids.
    const archived = await adminProductsRepository.setArchived(
      id,
      new Date(),
      scope.userId,
      async (tx) => {
        const locked = await lockedAmong([id], new Date(), tx);
        if (locked.has(id)) {
          throw new ConflictError(
            "This product has a live bidding event. Cancel the event, or let it finish, before archiving it."
          );
        }
      }
    );
    // An archived product sells nowhere, so it holds no completeness rows (dynamic-form Q9).
    await askCompleteness([scope.orgId], [id]);
    return archived;
  }

  /** Restore it, at the same URL it had (product-archive R6). */
  async restoreProduct(id: string, scope: ProductActor) {
    const product = await this.ownedByOrg(id, scope.orgId);
    if (!product.archivedAt) return product;
    const restored = await adminProductsRepository.setArchived(id, null, scope.userId);
    await askCompleteness([scope.orgId], [id]);
    return restored;
  }

  /**
   * The product, having established it is this org's to act on.
   *
   * Reported as not-found rather than forbidden: whether another org owns that id is
   * not this caller's business. Reads through the org-facing query deliberately, which
   * sees archived products — restoring one requires finding it first.
   */
  private async ownedByOrg(id: string, orgId: string) {
    const product = await productLookupRepository.getProductById(id);
    if (!product || product.org.id !== orgId) {
      throw new NotFoundError("Product not found");
    }
    return product;
  }

  /** `editor` names who made it; a team create is marked as the team's (product-form D11). */
  async createProduct(data: ProductFormInput, editor?: ProductEditor) {
    await this.checkLocations(data);
    await this.checkSlots(data);
    await this.checkKind(data);
    const money = this.moneyToPaise(data);
    const pricing = resolvePricing(null, formPricing(money));
    const priced = { ...this.withPricing(money, pricing), ...(await this.fill(data)) };
    await this.checkMarkdown(priced);
    const product = await adminProductsRepository.createProduct(priced, editor);
    await this.syncMarkdown(product.id, priced);
    await productMeasureService.madeOnSale(data.orgId, editor?.team ? MADE_AS.TEAM : MADE_AS.FORM, [{ productId: product.id, putOnSaleAt: new Date() }]);
    await askCompleteness([data.orgId], [product.id]);
    return product;
  }

  /**
   * A product made from a marketplace listing, inside the caller's transaction (product-merge D5).
   * The price arrives in paise already; type and facts are filled as any save fills them.
   */
  async createForListingIn(tx: Prisma.TransactionClient, data: ProductFormInput, archived: boolean) {
    await this.checkLocations(data);
    const filled = { ...data, ...(await this.fill(data)) };
    return await adminProductsRepository.createInTransaction(tx, filled, archived ? new Date() : null);
  }

  /** Name or description taken from a marketplace listing at a merge (product-merge Q6, Q13). */
  async updateNamedFieldsIn(tx: Prisma.TransactionClient, id: string, orgId: string, fields: { name?: string; description?: string }) {
    if (!(await adminProductsRepository.updateNamedFieldsIn(tx, id, orgId, fields))) throw new NotFoundError("Product not found");
  }

  async getProductById({ id }: { id: string }) {
    const product = await productLookupRepository.getProductById(id);
    if (!product) {
      throw new NotFoundError("Product not found");
    }
    return product;
  }

  /**
   * The fields a new product may take from one of the org's own. Scoped through
   * `ownedByOrg`, so a `copyFrom` naming another org's product is a 404, not a leak.
   * Archived products are copyable: the org can still see them on its Archived shelf.
   */
  async getCopySource(id: string, orgId: string): Promise<ProductCopySource> {
    // A draft is no copy source (listing-drafts D6): only what has been on sale is worth repeating.
    const product = toOnSale(await this.ownedByOrg(id, orgId));
    if (!product) throw new NotFoundError("Product not found");
    return {
      id: product.id,
      name: product.name,
      description: product.description ?? "",
      categoryId: product.category.id,
      tags: product.tags,
      flags: product.flags as ProductFlag[],
    };
  }

  async listCategoriesSoldBy(orgId: string): Promise<Array<{ id: string; name: string }>> {
    return productLookupRepository.listCategoriesSoldBy(orgId);
  }

  async listCopyOptions(orgId: string): Promise<ProductCopyOption[]> {
    return onlyOnSale(await productLookupRepository.listCopyOptions(orgId));
  }

  /** A person's save, refused when the product moved on since `seenVersion` was read (product-form D6). */
  async updateProduct(id: string, data: ProductFormInput & { seenVersion: number }, editor: ProductEditor, answerOrigins?: AnswerOrigins) {
    await this.checkLocations(data);
    await this.checkSlots(data);
    await this.checkKind(data);
    // What it stored before, so a marketplace's answers keep their mark on this save (marketplace-facts Q31).
    const before = await adminProductsRepository.marketplaceFacts(data.orgId, id);
    // A draft and a product on sale never share a save path (listing-drafts D13).
    if (before && before.putOnSaleAt === null) throw new ConflictError(DRAFT_MESSAGE.USE_THE_DRAFT_SAVE);
    await marks.checked(data.orgId, id, data.suggestionMarks);
    const stored = before ? { facts: before.facts as never, measurements: before.measurements as never } : undefined;
    const money = this.moneyToPaise(data);
    // What is stored decides what a save writes: a product whose pricing the form left as shown keeps its
    // price, MRP and offers exactly (product-pricing.types.ts).
    const pricing = resolvePricing(
      before?.price != null ? { price: before.price, mrpPaise: before.mrpPaise, markdownPaise: await promotionService.productMarkdownPaise(id) } : null,
      formPricing(money),
    );
    const priced = { ...this.withPricing(money, pricing), ...(await this.fill(data, stored, answerOrigins)) };
    if (pricing.markdownPaise !== undefined) await this.checkMarkdown(priced, id);
    const product = await adminProductsRepository.updateProduct(id, { ...priced, seenVersion: data.seenVersion }, editor);
    if (!product) {
      throw new NotFoundError("Product not found");
    }
    if (pricing.markdownPaise !== undefined) await this.syncMarkdown(id, priced);
    // From before drafts: its record starts at its first save (D14).
    if (before?.putOnSaleAt) await productMeasureService.madeOnSale(data.orgId, MADE_AS.BEFORE_DRAFTS, [{ productId: id, putOnSaleAt: before.putOnSaleAt }]);
    // The marks the form held at this save are what it suggested and kept; counted once (D17).
    if (Object.keys(data.suggestionMarks ?? {}).length > 0) {
      await productMeasureService.suggestionOutcome(id, data.orgId, data.suggestionMarks ?? {}, { name: priced.name, description: data.description, keyFeatures: data.keyFeatures, categoryId: priced.categoryId });
    }
    // What each channel still needs from it is recomputed off the request (dynamic-form D3).
    await askCompleteness([data.orgId], [id]);
    return product;
  }

  /** The first change makes the draft (R1); `copyFrom` starts it from one of the shop's own products (copy-product R2). */
  async createDraft(orgId: string, input: ProductDraftCreate, editor: ProductEditor): Promise<DraftSavedDTO> {
    if (!hasContent(input)) throw new DomainError(DRAFT_MESSAGE.NOTHING_TO_SAVE);
    const { copyFrom, ...fields } = input;
    await marks.checked(orgId, null, fields.suggestionMarks);
    const copied = copyFrom ? await this.copyFields(copyFrom, orgId) : {};
    const merged: ProductDraftSave | ProductDraftCreate = { ...copied, ...fields };
    const write = await this.draftWrite(orgId, merged, null);
    const draft = await adminProductsRepository.createDraft(orgId, write, editor);
    const madeAs = editor.team ? MADE_AS.TEAM : copyFrom ? MADE_AS.COPY : MADE_AS.FORM;
    await productMeasureService.draftSaved({ productId: draft.id, orgId, madeAs, activeSeconds: input.activeSeconds, copied });
    if (input.stepChanged) await askCompleteness([orgId], [draft.id]);
    return draft;
  }

  /** An autosave: the fields that changed, compared on the version the device holds (D11). */
  async saveDraft(id: string, orgId: string, input: ProductDraftSave, editor: ProductEditor, answerOrigins?: AnswerOrigins): Promise<DraftSavedDTO> {
    const { seenVersion, ...fields } = input;
    await marks.checked(orgId, id, fields.suggestionMarks);
    const write = await this.draftWrite(orgId, fields, id, answerOrigins);
    const draft = await adminProductsRepository.patchDraft(id, orgId, seenVersion, write, editor);
    await productMeasureService.draftSaved({ productId: id, orgId, madeAs: editor.team ? MADE_AS.TEAM : MADE_AS.FORM, activeSeconds: input.activeSeconds });
    if (input.stepChanged) await askCompleteness([orgId], [id]);
    return draft;
  }

  /**
   * The product as one change needs it (listing-chat D3): this shop's own, a draft or on sale, with its answers, stock, gallery
   * and the markdown it runs. Another shop's is not found.
   */
  async changeBasis(id: string, orgId: string): Promise<ProductChangeBasis> {
    const p = await productLookupRepository.getProductById(id);
    if (!p || p.org.id !== orgId) throw new NotFoundError("Product not found");
    const onSale = p.putOnSaleAt !== null;
    return {
      id: p.id, orgId, onSale, archived: p.archivedAt !== null, version: p.version,
      name: p.name, description: p.description, keyFeatures: p.keyFeatures, categoryId: p.categoryId,
      productType: p.productType, kind: p.kind, price: p.price, mrpPaise: p.mrpPaise,
      markdownPaise: onSale ? await promotionService.productMarkdownPaise(id) : null,
      weight: p.weight, facts: p.facts, measurements: p.measurements,
      stock: p.stockLocations.map((row) => ({ orgAddressId: row.orgAddressId, quantity: row.quantity })),
      tags: p.tags, flags: p.flags as ProductFlag[],
      media: p.media.map((m) => ({ kind: m.kind, ref: m.ref, description: m.description ?? undefined, isThumbnail: m.isThumbnail, slot: m.slot ?? null })),
      sku: p.sku, barcode: p.barcode, currency: p.currency, lowStockThreshold: p.lowStockThreshold, familyId: p.familyId, brandId: p.brandId,
    };
  }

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
      const rows = change.stock && [...basis.stock.filter((r) => !change.stock!.some((c) => c.orgAddressId === r.orgAddressId)), ...change.stock.map(({ orgAddressId, quantity }) => ({ orgAddressId, quantity }))];
      const input: ProductDraftSave = {
        seenVersion: change.seenVersion,
        ...change.fields,
        ...(change.price !== undefined ? { price: change.price } : {}),
        ...(change.mrp !== undefined ? { mrp: change.mrp } : {}),
        ...(change.weightKg !== undefined ? { weight: change.weightKg } : {}),
        ...(rows ? { stockLocations: rows } : {}),
        ...(answering ? { facts, measurements } : {}),
      };
      const saved = await this.saveDraft(basis.id, basis.orgId, input, editor, origins);
      return { version: saved.version };
    }

    // On sale: MRP and what buyers pay are the form's two figures; naming neither sends them as shown, which writes nothing.
    const shown = pricingForForm({ price: basis.price ?? 0, mrpPaise: basis.mrpPaise, markdownPaise: basis.markdownPaise });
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
      stockLocations: change.stock ?? [],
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
    const saved = await this.updateProduct(basis.id, form, editor, origins);
    return { version: saved.version };
  }

  async removeDraft(id: string, orgId: string) {
    const result = await adminProductsRepository.removeDraft(id, orgId);
    if (result.removed) await productMeasureService.draftRemoved(id, orgId);
    return result;
  }

  /**
   * Put on sale (D12). The typed sale price is judged first (Q20) and becomes a markdown once the product is
   * on sale (Q32). With no stock recorded and nowhere to keep any, the refusal says so (ux.md S3, Q29).
   */
  async putOnSale(id: string, orgId: string, input: PutOnSaleInput, editor: ProductEditor): Promise<PutOnSaleResult> {
    const salePaise = input.salePrice === undefined ? undefined : rupeesToPaise(input.salePrice);
    if (salePaise !== undefined) {
      const draft = await this.ownedByOrg(id, orgId);
      if (draft.price !== null && draft.putOnSaleAt === null) await this.checkSaleBelowPrice({ salePrice: salePaise, price: draft.price, orgId });
    }
    const { clearedMarks, current, ...result } = await adminProductsRepository.putOnSale(id, orgId, input.seenVersion, editor);
    if (result.status === "missing") {
      const noAddress = result.missing.includes(SALE_ITEM.STOCK) && (await orgAddressRepository.listByOrg(orgId)).length === 0;
      return noAddress ? { ...result, reason: PUT_ON_SALE_REASON.NO_PICKUP_ADDRESS } : result;
    }
    if (salePaise !== undefined && salePaise < result.product.price) {
      // On sale already: a failure here must not become a 500 whose retry meets "already on sale" (review U8). The price
      // was judged before the lock against the draft's then price; one edited since is simply not marked down.
      try {
        await this.syncMarkdown(id, { salePrice: salePaise, price: result.product.price, name: result.product.name, orgId });
      } catch (error) {
        console.error("[product] sale price not saved after Put on sale", { productId: id, error });
      }
    }
    await productMeasureService.putOnSale(id, orgId);
    if (result.status === "onSale" && current) await productMeasureService.suggestionOutcome(id, orgId, clearedMarks, current);
    await askCompleteness([orgId], [id]);
    // The chat says it too, after the command committed and never failing it; the marks left unchecked are named (listing-chat D9).
    if (result.status === "onSale") {
      await chatRecordService.recordMessage({
        productId: id, authorKind: editor.team ? CHAT_AUTHOR.TEAM : CHAT_AUTHOR.SHOP, authorId: editor.userId,
        kind: CHAT_MESSAGE_KIND.PUT_ON_SALE, facts: Object.keys(clearedMarks),
      });
    }
    return result;
  }

  /** A draft's sale price is judged against a price the body may not carry: at or above it is refused at the field (R15), else the ceiling decides. */
  private async checkSaleBelowPrice(data: { salePrice: number; price: number; orgId: string }, productId?: string): Promise<void> {
    if (data.salePrice >= data.price) throw new DomainError(DRAFT_MESSAGE.SALE_ABOVE_PRICE, { field: "salePrice" });
    await this.checkMarkdown(data, productId);
  }

  /** The description, category, tags, flags and answers of one of the shop's own products; never a draft (copy-product R2, D6). */
  private async copyFields(copyFrom: string, orgId: string): Promise<ProductDraftCreate> {
    const source = await this.getCopySource(copyFrom, orgId);
    return copiedFields(source, await adminProductsRepository.marketplaceFacts(orgId, copyFrom));
  }

  /**
   * A draft body past the service's seams: money to paise, stock at the shop's own locations, a gallery slot the
   * category asks for, and the answers filled when anything they depend on changed. Nothing here fills in the
   * minimum (R4): a weight, a price and a category stay as the shop left them.
   */
  private async draftWrite(orgId: string, fields: Omit<ProductDraftSave, "seenVersion"> | ProductDraftCreate, id: string | null, answerOrigins?: AnswerOrigins): Promise<DraftWrite> {
    const { salePrice, activeSeconds: _seconds, stepChanged: _step, mrp, facts, measurements, copyFrom: _copy, ...rest } = fields as ProductDraftCreate & { copyFrom?: string };
    if (rest.stockLocations?.length) await this.checkLocations({ orgId, stockLocations: rest.stockLocations });
    const write: DraftWrite = { ...rest, price: rest.price === undefined || rest.price === null ? rest.price : rupeesToPaise(rest.price) };
    if (mrp !== undefined) write.mrpPaise = mrp === null ? null : rupeesToPaise(mrp);
    const answered = facts !== undefined || measurements !== undefined || rest.categoryId !== undefined || rest.brandId !== undefined || rest.familyId !== undefined || rest.kind !== undefined;
    const stored = answered && id ? await adminProductsRepository.marketplaceFacts(orgId, id) : null;
    const categoryId = rest.categoryId === undefined ? (stored?.categoryId ?? null) : rest.categoryId;
    if (rest.media?.some((item) => item.slot) && categoryId) {
      const list = resolveShotList(categoryId, await categoryRepository.list());
      const unknown = unknownSlots(rest.media.map((item) => item.slot), list);
      if (unknown.length) throw new DomainError(`This category has no "${unknown[0]}" slot`, { status: 400, field: "media" });
    }
    if (rest.kind && categoryId) await this.checkKind({ categoryId, kind: rest.kind } as ProductFormInput);
    if (salePrice !== undefined) {
      const price = write.price ?? (id ? (await this.ownedByOrg(id, orgId)).price : null);
      if (price !== null && price !== undefined) await this.checkSaleBelowPrice({ salePrice: rupeesToPaise(salePrice), price, orgId }, id ?? undefined);
    }
    if (answered) {
      const filled = await fillListing({
        categoryId: categoryId ?? "",
        orgId,
        familyId: (rest.familyId === undefined ? stored?.familyId : rest.familyId) ?? null,
        brandId: (rest.brandId === undefined ? stored?.brandId : rest.brandId) ?? null,
        facts: (facts ?? undefined) as never,
        measurements: (measurements ?? undefined) as never,
        stored: stored ? { facts: stored.facts as never, measurements: stored.measurements as never } : undefined,
        answerOrigins,
      });
      write.answers = { facts: filled.facts as never, measurements: filled.measurements as never };
    }
    return write;
  }

  /**
   * The listing vocabulary's answers, worked out on save
   * ([inherited-facts](../../docs/specs/listing-vocabulary/inherited-facts/) D2). Nothing here
   * refuses a save: a product with facts unanswered still sells on this storefront and is told
   * what is missing instead (listing-vocabulary spec R5).
   */
  private async fill(data: ProductFormInput, stored?: { facts?: never; measurements?: never }, answerOrigins?: AnswerOrigins) {
    const filled = await fillListing({
      categoryId: data.categoryId,
      orgId: data.orgId,
      familyId: data.familyId ?? null,
      brandId: data.brandId ?? null,
      facts: data.facts as never,
      measurements: data.measurements as never,
      stored,
      answerOrigins,
    });
    return {
      productType: filled.productType,
      facts: filled.facts,
      measurements: filled.measurements,
    };
  }

  /** A kind must be one its type holds — otherwise no channel can map it (product-types D3). */
  private async checkKind(data: ProductFormInput): Promise<void> {
    if (!data.kind) return;
    const key = resolveProductType(data.categoryId, await categoryRepository.list());
    const type = await productTypeRepository.byKey(key);
    if (!holdsKind(type, data.kind)) {
      throw new DomainError(
        type
          ? `"${data.kind}" is not a kind of ${type.label}`
          : "This category has no product type, so it holds no kinds",
        { status: 400, field: "kind" },
      );
    }
  }

  /** A gallery slot must be one the product's category asks for (media-library R4, D4). */
  private async checkSlots(data: ProductFormInput): Promise<void> {
    const used = data.media.map((item) => item.slot);
    if (!used.some(Boolean)) return;
    const list = resolveShotList(data.categoryId, await categoryRepository.list());
    const unknown = unknownSlots(used, list);
    if (unknown.length) {
      throw new DomainError(`This category has no "${unknown[0]}" slot`, { status: 400, field: "media" });
    }
  }

  private async checkLocations(data: Pick<ProductFormInput, "orgId" | "stockLocations">): Promise<void> {
    const locations = await orgAddressRepository.listByOrg(data.orgId);
    assertLocationsBelongToOrg(data.stockLocations, locations.map((l) => l.id));
  }

  /**
   * A sale price is refused below the shop's discount ceiling before the product is saved
   * (offers-hardening Q7). One the save leaves as it was is not re-judged: `setProductMarkdown`
   * writes nothing for it, and the engine clamps it, so an old markdown cannot block an edit.
   */
  private async checkMarkdown(
    data: Pick<ProductFormInput, "salePrice" | "price" | "orgId">,
    productId?: string,
  ): Promise<void> {
    if (!isMarkdown(data)) return;
    await promotionService.assertSalePriceWithinCeiling(data.orgId, data.price, data.salePrice, productId);
  }

  // A sale price is an org-funded offer, not a column (promotions D9); clearing it deactivates the offer, which an order may name.
  private async syncMarkdown(
    productId: string,
    data: Pick<ProductFormInput, "salePrice" | "price" | "name" | "orgId">,
  ): Promise<void> {
    await promotionService.setProductMarkdown({
      productId,
      productName: data.name,
      orgId: data.orgId,
      fixedPricePaise: isMarkdown(data) ? data.salePrice : null,
    });
  }

  /**
   * The rupees→paise seam (Invariant 3). The form collects rupees because humans type
   * rupees; everything past this line is integer paise. Conversion happens here rather
   * than in a Zod transform because the same schema validates on both client and
   * server (ADR-0013) — a transform would run twice and multiply by 100 twice.
   */
  /** The form's two figures as the stored ones: `price` is the MRP unless a legacy gap says otherwise. */
  private withPricing(data: ProductFormInput, pricing: PricingWrite): ProductFormInput {
    return { ...data, price: pricing.price, salePrice: pricing.markdownPaise ?? undefined, mrp: pricing.mrpPaise };
  }

  private moneyToPaise(data: ProductFormInput): ProductFormInput {
    return {
      ...data,
      price: rupeesToPaise(data.price),
      salePrice: data.salePrice === undefined ? undefined : rupeesToPaise(data.salePrice),
      mrp: data.mrp === undefined || data.mrp === null ? data.mrp : rupeesToPaise(data.mrp),
    };
  }
}

export const productsService = new ProductsService();

/** A sale price that marks the product down; anything else clears the markdown. */
function isMarkdown<T extends { salePrice?: number; price: number }>(data: T): data is T & { salePrice: number } {
  return data.salePrice !== undefined && data.salePrice > 0 && data.salePrice < data.price;
}