/**
 * Admin Product Repository
 * Handles database operations for product management
 */

import { productValueRepository } from "@server/listing/product-value.repository";
import { prisma } from "@server/shared/prisma";
import {
    DEFAULT_WEIGHT_KG,
    type MarketplaceFill,
    type MarketplaceFilled,
    type ProductFilters,
    type ProductFormInput,
    type ProductPersistInput,
} from "@server/catalog/admin.product.types";
import { ProductFlag } from "@server/catalog/product.flags";
import { Prisma } from "@prisma/client";
import { quietDraftWrites, QUIET_TABLES } from "@server/shared/quiet-writes";
import { noteTables } from "@server/shared/table-writes";
import { draftColumns, draftMediaWrite, asDraftStep, type DraftWrite } from "@server/catalog/product-draft.shape";
import { DRAFT_MESSAGE, type DraftSavedDTO, type PutOnSaleResult, type PutOnSaleWritten } from "@server/catalog/product-draft.types";
import { saleMinimum } from "@server/catalog/product.sale-minimum";
import { applySuggestionSql } from "@server/catalog/product-suggestion.sql";
import { asMarks, nextMarks, writtenSuggestionFields } from "@server/catalog/suggestion-marks";
import type { SuggestionField, SuggestionFill, SuggestionMarks } from "@server/catalog/suggestion-marks.types";
import { slugCandidates, isUniqueViolation } from "@server/shared/slug";
import { blankToNull } from "@server/shared/nullable";
import { ConflictError, NotFoundError } from "@server/shared/domain-error";
import { ARCHIVED, NOT_DRAFT, ON_SALE, shelfFilter } from "@server/catalog/product.visibility";
import { PRODUCT_MEDIA_ASSET_SELECT } from "@server/catalog/product.read.repository";
import { PRODUCT_DETAILS_SELECT, oneWithAnswers, withAnswers } from "@server/catalog/product-lookup.repository";
import { stockRepository } from "@server/catalog/stock.repository";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { pushStockSpec } from "@server/shared/jobs/push-stock.job";
import { startListingsSpec } from "@server/shared/jobs/start-listings.job";
import { recordAdminActionIn } from "@server/shared/audit/audit.service";
import { isEmptyEntry, listingIdentity, mediaWrite, withAssetIds } from "@server/catalog/product-write-shapes";
import { mediaAssetRepository } from "@server/catalog/media-asset.repository";
import { MEDIA_TAG } from "@server/catalog/media-library.types";
import { VERSION_FIELD, versionConflictMessage } from "@server/catalog/product-edit";
import { BULK_PRICE_MODE, MAX_PRICE_PAISE, PRODUCT_AUDIT_ACTION, type BulkPriceChange } from "@server/catalog/product-bulk.types";

/** The person saving: the version moves and they are named on the product (product-form D6, D7). */
export interface ProductEditor {
    userId: string;
    /** A Bhendi Bazaar team save, which marks the product until the shop next saves it. */
    team: boolean;
}

export class AdminProductsRepository {
    /**
     * The product already wearing this SKU in this org, so the refusal can name it.
     * SKU uniqueness is org-scoped (bulk-catalog-upload R4): the constraint is
     * (orgId, sku), and the violation surfaces as a correctable form error rather
     * than a raw P2002.
     */
    private async skuConflictError(orgId: string, sku: string | null | undefined, draft = false) {
        const taken = sku
            ? await prisma.product.findUnique({
                  where: { orgId_sku: { orgId, sku } },
                  select: { name: true, archivedAt: true },
              })
            : null;
        // An archived product still holds its SKU, so the clash is with something the
        // org cannot see in its default list. Saying so is the whole mitigation
        // (ADR-0029 D8) — "already in use" would send them hunting for a product that
        // is not there.
        const message = !taken
            ? `SKU "${sku}" is already used by another product in this organisation`
            : taken.archivedAt
              ? `SKU "${sku}" is still held by "${taken.name}", which is archived. An archived product keeps its SKU so it can be restored — reuse the code by restoring and editing that product, or choose another.`
              : draft
                ? `${sku} is already used by "${taken.name}" in your shop. Pick another, or leave it empty.`
                : `Your product '${taken.name}' already uses this code.`;
        return new ConflictError(message, { field: "sku" });
    }

    /**
     * Create new product
     */
    async createProduct(data: ProductPersistInput, editor?: ProductEditor) {
        // The slug is derived from the name, never taken from input, and settled by
        // the unique constraint rather than a prior availability query — checking
        // first is a race the database already arbitrates.
        const candidates = slugCandidates(data.name);
        for (let attempt = 0; ; attempt++) {
            const slug = candidates.next().value as string;
            try {
                return await this.insertProduct(slug, data, editor);
            } catch (error) {
                if (isUniqueViolation(error, "slug") && attempt < 25) continue;
                if (isUniqueViolation(error, "sku")) {
                    throw await this.skuConflictError(data.orgId, data.sku);
                }
                throw error;
            }
        }
    }

    private async insertProduct(slug: string, data: ProductPersistInput, editor?: ProductEditor) {
        return await prisma.$transaction(async (tx) => await this.insertProductIn(tx, slug, data, null, editor));
    }

    /**
     * Create a product inside a caller's transaction (product-merge D5). The slug is chosen free
     * first: a duplicate aborts a Postgres transaction, so the retry `createProduct` does cannot
     * happen in here, and a rare race fails the whole save as retryable instead.
     */
    async createInTransaction(tx: Prisma.TransactionClient, data: ProductPersistInput, archivedAt: Date | null) {
        const candidates = slugCandidates(data.name);
        const base = candidates.next().value as string;
        const taken = new Set(
            (await tx.product.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } })).map((row) => row.slug),
        );
        let slug = base;
        while (taken.has(slug)) slug = candidates.next().value as string;
        try {
            return await this.insertProductIn(tx, slug, data, archivedAt);
        } catch (error) {
            if (isUniqueViolation(error, "sku")) throw await this.skuConflictError(data.orgId, data.sku);
            if (isUniqueViolation(error, "slug")) throw new ConflictError("Couldn't save. Nothing was changed. Try again.");
            throw error;
        }
    }

    /** The two fields a merge may take from a marketplace listing (product-merge Q6, Q13). */
    async updateNamedFieldsIn(
        tx: Prisma.TransactionClient,
        id: string,
        orgId: string,
        fields: { name?: string; description?: string },
    ): Promise<boolean> {
        if (fields.name === undefined && fields.description === undefined) return true;
        const result = await tx.product.updateMany({
            where: { id, orgId },
            data: {
                ...(fields.name !== undefined ? { name: fields.name } : {}),
                ...(fields.description !== undefined ? { description: fields.description } : {}),
            },
        });
        return result.count === 1;
    }

    /**
     * Put copied photos on a product (product-merge D6): appended after what it has, or replacing
     * its images (videos stay). The first image becomes the main photo when replacing.
     */
    async setImages(productId: string, orgId: string, refs: string[], mode: "append" | "replace") {
        if (refs.length === 0) return;
        await prisma.$transaction(async (tx) => {
            const product = await tx.product.findFirst({ where: { id: productId, orgId }, select: { id: true } });
            if (!product) return;
            if (mode === "replace") await tx.productMedia.deleteMany({ where: { productId, kind: "IMAGE" } });
            const existing = await tx.productMedia.findMany({
                where: { productId },
                select: { ref: true, position: true },
                orderBy: { position: "asc" },
            });
            const have = new Set(existing.map((row) => row.ref));
            const fresh = refs.filter((ref) => !have.has(ref));
            if (fresh.length === 0) return;
            const start = existing.length === 0 ? 0 : existing[existing.length - 1].position + 1;
            const rows = await withAssetIds(
                fresh.map((ref) => ({ kind: "IMAGE" as const, ref })),
                orgId,
                tx,
            );
            const makesCover = mode === "replace" || existing.length === 0;
            if (makesCover) await tx.productMedia.updateMany({ where: { productId }, data: { isThumbnail: false } });
            await tx.productMedia.createMany({
                data: rows.map((row, index) => ({
                    productId,
                    kind: row.kind,
                    ref: row.ref,
                    assetId: row.assetId,
                    position: start + index,
                    isThumbnail: makesCover && index === 0,
                })),
            });
            if (makesCover) await tx.product.update({ where: { id: productId }, data: { thumbnail: rows[0].ref } });
        });
    }

    /**
     * A marketplace listing's answers onto a product (marketplace-facts D7): under the row's lock,
     * only what is still empty, so an edit made meanwhile wins. Returns what it filled.
     */
    async fillFromMarketplace(orgId: string, id: string, fill: MarketplaceFill, within?: Prisma.TransactionClient): Promise<MarketplaceFilled | null> {
        const run = async (tx: Prisma.TransactionClient): Promise<MarketplaceFilled | null> => {
            const [row] = await tx.$queryRaw<Array<{ weight: number | null; mrpPaise: number | null; brandId: string | null }>>`
                SELECT weight, "mrpPaise", "brandId" FROM "Product" WHERE id = ${id} AND "orgId" = ${orgId} AND "putOnSaleAt" IS NOT NULL FOR UPDATE`;
            if (!row) return null;
            // Read under the row's lock from the value rows, where the answers live (dynamic-form Q16).
            const held = await productValueRepository.answersOf(id, tx);
            const facts = { ...held.facts };
            const measurements = { ...held.measurements };
            const filled: MarketplaceFilled = { facts: [], measurements: [], weight: false, mrp: false, brand: false };
            for (const [key, entry] of Object.entries(fill.facts)) {
                if (isEmptyEntry(facts[key])) (facts[key] = entry), filled.facts.push(key);
            }
            for (const [key, entry] of Object.entries(fill.measurements)) {
                if (isEmptyEntry(measurements[key])) (measurements[key] = entry), filled.measurements.push(key);
            }
            // Every product starts at the default weight, so it counts as unset (marketplace-facts Q28).
            filled.weight = fill.weightKg !== null && (row.weight === null || row.weight === DEFAULT_WEIGHT_KG);
            filled.mrp = fill.mrpPaise !== null && row.mrpPaise === null;
            filled.brand = fill.brandId !== null && row.brandId === null;
            if (!filled.facts.length && !filled.measurements.length && !filled.weight && !filled.mrp && !filled.brand) return filled;
            if (filled.weight || filled.mrp || filled.brand) {
                await tx.product.update({
                    where: { id },
                    data: {
                        ...(filled.weight ? { weight: fill.weightKg } : {}),
                        ...(filled.mrp ? { mrpPaise: fill.mrpPaise } : {}),
                        ...(filled.brand ? { brandId: fill.brandId } : {}),
                    },
                    select: { id: true },
                });
            }
            await productValueRepository.writeAnswersIn(tx, id, { facts, measurements, weight: filled.weight ? fill.weightKg : row.weight });
            return filled;
        };
        // In a settle's transaction, the facts are saved with the product (marketplace-facts Q35).
        return within ? await run(within) : await prisma.$transaction(run);
    }

    /**
     * One answer set from the marketplace card (marketplace-facts D8): chosen, changed or reset; null
     * clears it. An answer is refused when the shop answered meanwhile, naming what it answered.
     */
    async setMarketplaceAnswer(
        orgId: string,
        id: string,
        column: "facts" | "measurements",
        key: string,
        entry: Record<string, unknown> | null,
        onlyIfEmpty: boolean,
    ): Promise<{ saved: true } | { saved: false; current: unknown } | null> {
        return await prisma.$transaction(async (tx) => {
            const [row] = await tx.$queryRaw<Array<{ weight: number | null }>>`SELECT weight FROM "Product" WHERE id = ${id} AND "orgId" = ${orgId} FOR UPDATE`;
            if (!row) return null;
            const held = await productValueRepository.answersOf(id, tx);
            const entries = { ...held[column] };
            if (onlyIfEmpty && !isEmptyEntry(entries[key])) return { saved: false, current: (entries[key] as { value?: unknown }).value };
            if (entry) entries[key] = entry;
            else delete entries[key];
            await productValueRepository.writeAnswersIn(tx, id, { ...held, [column]: entries, weight: row.weight });
            return { saved: true };
        });
    }

    /**
     * An existing product joins a family made from its marketplace listings (family-merge D3):
     * only while it is in no family, or in the one the owner chose to move it from. The count is the verdict.
     */
    async setFamilyIn(tx: Prisma.TransactionClient, orgId: string, id: string, familyId: string, fromFamilyId: string | null): Promise<boolean> {
        const result = await tx.product.updateMany({ where: { id, orgId, familyId: fromFamilyId }, data: { familyId } });
        return result.count === 1;
    }

    /** The category a marketplace's type led the shop to choose; the product's type follows it (marketplace-facts Q25, Q27). */
    async setCategoryFromMarketplace(orgId: string, id: string, categoryId: string, productType: string | null): Promise<boolean> {
        return await prisma.$transaction(async (tx) => {
            const result = await tx.product.updateMany({ where: { id, orgId }, data: { categoryId, productType, kind: null } });
            if (result.count !== 1) return false;
            await productValueRepository.rederiveIn(tx, [id]);
            return true;
        });
    }

    /** Undo one answer only while it is still the one given (readiness-fix R3): a later edit is never undone. */
    async clearFactIf(orgId: string, id: string, key: string, value: string): Promise<boolean> {
        return await prisma.$transaction(async (tx) => {
            const [row] = await tx.$queryRaw<Array<{ weight: number | null }>>`SELECT weight FROM "Product" WHERE id = ${id} AND "orgId" = ${orgId} FOR UPDATE`;
            if (!row) return false;
            const held = await productValueRepository.answersOf(id, tx);
            const entries = { ...held.facts };
            if ((entries[key] as { value?: unknown } | undefined)?.value !== value) return false;
            delete entries[key];
            await productValueRepository.writeAnswersIn(tx, id, { facts: entries, measurements: held.measurements, weight: row.weight });
            return true;
        });
    }

    /** A family's members, archived included, for adding to it (family-merge Q20): what each answers, to tell new ones apart. */
    async familyMembers(orgId: string, familyId: string) {
        return await withAnswers(await prisma.product.findMany({
            where: { orgId, familyId },
            select: { id: true, name: true, sku: true, categoryId: true, productType: true },
            orderBy: { name: "asc" },
        }));
    }

    /** What filling from a marketplace needs of a product, and what its card shows (marketplace-facts D5, D6). */
    async marketplaceFacts(orgId: string, id: string) {
        return await oneWithAnswers(await prisma.product.findFirst({
            where: { id, orgId },
            select: { id: true, categoryId: true, productType: true, kind: true, brandId: true, familyId: true, weight: true, mrpPaise: true, putOnSaleAt: true, price: true },
        }));
    }

    /** The draft's row under lock, or null: gone, another shop's, or already on sale (listing-drafts D11). */
    private async lockDraft(tx: Prisma.TransactionClient, id: string, orgId: string) {
        const [row] = await tx.$queryRaw<Array<{ version: number; draftStep: string | null; weight: number | null; suggestionMarks: unknown }>>`
            SELECT version, "draftStep", weight, "suggestionMarks" FROM "Product" WHERE id = ${id} AND "orgId" = ${orgId} AND "putOnSaleAt" IS NULL FOR UPDATE`;
        return row ?? null;
    }

    /** Why there is no draft to lock, worded for the shop (ux.md S2, S4, S5). */
    private async noDraft(tx: Prisma.TransactionClient, id: string, orgId: string, onSale: string) {
        const row = await tx.product.findFirst({ where: { id, orgId }, select: { id: true } });
        return row ? new ConflictError(onSale) : new NotFoundError(DRAFT_MESSAGE.REMOVED);
    }

    /** The gallery, the stock and the answers of a draft write, each only when it names them; the caller holds the lock. */
    private async writeDraftChildren(tx: Prisma.TransactionClient, id: string, orgId: string, w: DraftWrite, media: ReturnType<typeof draftMediaWrite> | null, weight: number | null, fresh = false) {
        if (media) {
            // A product made a moment ago has no gallery to replace.
            if (!fresh) await tx.productMedia.deleteMany({ where: { productId: id } });
            const rows = await withAssetIds(media.rows, orgId, tx, false);
            if (rows.length) await tx.productMedia.createMany({ data: rows.map((row) => ({ ...row, productId: id })) });
        }
        if (w.stockLocations) await stockRepository.setDraftRows(id, w.stockLocations, tx);
        if (w.answers || w.weight !== undefined || w.categoryId !== undefined) {
            const held = w.answers ?? (await productValueRepository.answersOf(id, tx));
            await productValueRepository.writeAnswersIn(tx, id, { facts: held.facts, measurements: held.measurements, weight });
        }
    }

    private async asSku<T>(orgId: string, sku: string | undefined, run: () => Promise<T>): Promise<T> {
        try {
            return await run();
        } catch (error) {
            // Only the draft commands come here: a draft's refusal is worded as ux.md's copy deck has it (R15).
            if (isUniqueViolation(error, "sku")) throw await this.skuConflictError(orgId, sku, true);
            throw error;
        }
    }

    /**
     * Make a draft from its first change (listing-drafts D11): no slug, no weight unless given, `putOnSaleAt` null.
     * Inside the quiet scope, so making one clears no cached read.
     */
    async createDraft(orgId: string, w: DraftWrite, editor: ProductEditor): Promise<DraftSavedDTO> {
        return await this.asSku(orgId, w.sku, () => quietDraftWrites("new-draft", () => prisma.$transaction((tx) => this.createDraftIn(tx, orgId, w, editor))));
    }

    /** The draft's write in the caller's transaction; no editor is a worker's (a batch's), which names no one (bulk-photo-drop D5). */
    async createDraftIn(tx: Prisma.TransactionClient, orgId: string, w: DraftWrite, editor: ProductEditor | null): Promise<DraftSavedDTO> {
        const now = new Date();
        const media = w.media ? draftMediaWrite(w.media) : null;
        const product = await tx.product.create({
            data: {
                ...draftColumns(w),
                orgId,
                putOnSaleAt: null,
                madeAsDraft: true,
                weight: w.weight ?? null,
                tags: w.tags ?? [],
                thumbnail: media?.thumbnail ?? null,
                lastEditedById: editor?.userId ?? null,
                lastEditedAt: now,
                teamEditedAt: editor?.team ? now : null,
            },
            select: { id: true, version: true, draftStep: true },
        });
        await this.writeDraftChildren(tx, product.id, orgId, w, media, w.weight ?? null, true);
        return { id: product.id, version: product.version, lastEditedAt: now, draftStep: asDraftStep(product.draftStep), putOnSaleAt: null };
    }

    /**
     * An autosave: changed fields only, a compare-and-set on `version`, which it bumps and returns so the device's
     * own saves never conflict (D11). A SKU the shop already uses writes nothing and is that field's error (R15).
     */
    async patchDraft(id: string, orgId: string, seenVersion: number, w: DraftWrite, editor: ProductEditor): Promise<DraftSavedDTO> {
        return await this.asSku(orgId, w.sku, () => quietDraftWrites(id, () => prisma.$transaction(async (tx) => {
            const locked = await this.lockDraft(tx, id, orgId);
            if (!locked) throw await this.noDraft(tx, id, orgId, DRAFT_MESSAGE.PUT_ON_SALE_ELSEWHERE);
            if (locked.version !== seenVersion) throw await this.versionConflict(tx, id, orgId, editor.userId, true);
            const now = new Date();
            const media = w.media ? draftMediaWrite(w.media) : null;
            const written = writtenSuggestionFields(w);
            await tx.product.updateMany({
                where: { id, orgId, putOnSaleAt: null },
                data: {
                    ...draftColumns(w),
                    ...(media ? { thumbnail: media.thumbnail } : {}),
                    // An edit clears its field's mark unless the same save marks it (ai-listing-assist D15).
                    ...(written.length || w.suggestionMarks ? { suggestionMarks: nextMarks(asMarks(locked.suggestionMarks), written, w.suggestionMarks) } : {}),
                    version: { increment: 1 },
                    lastEditedById: editor.userId,
                    lastEditedAt: now,
                    teamEditedAt: editor.team ? now : null,
                },
            });
            await this.writeDraftChildren(tx, id, orgId, w, media, w.weight !== undefined ? w.weight : locked.weight);
            return { id, version: seenVersion + 1, lastEditedAt: now, draftStep: w.draftStep ?? asDraftStep(locked.draftStep), putOnSaleAt: null };
        })));
    }

    /**
     * What a suggestion fills of a draft (ai-listing-assist D15): one statement, each field only where it is still empty,
     * its mark added, the version left alone. Returns the fields it filled; none for a product on sale or another shop's.
     */
    async applySuggestion(id: string, orgId: string, writingId: string, fill: SuggestionFill): Promise<SuggestionField[]> {
        const statement = applySuggestionSql(id, orgId, writingId, fill);
        if (!statement) return [];
        const [row] = await quietDraftWrites(id, () => prisma.$queryRaw<Array<Record<SuggestionField, boolean>>>(statement));
        return row ? (Object.keys(row) as SuggestionField[]).filter((field) => row[field]) : [];
    }

    /**
     * Remove a draft (Q3): the row goes, its children cascade, and the photographs stay in the library because
     * `MediaAsset` is held from the gallery's side only. Already removed is success (ux.md S5 Stale).
     */
    async removeDraft(id: string, orgId: string): Promise<{ removed: boolean }> {
        return await quietDraftWrites(id, () => prisma.$transaction(async (tx) => {
            if (!(await this.lockDraft(tx, id, orgId))) {
                const gone = await this.noDraft(tx, id, orgId, DRAFT_MESSAGE.CANNOT_REMOVE);
                if (gone instanceof NotFoundError) return { removed: false };
                throw gone;
            }
            // The lock above already holds it a draft; the predicate is D9's second lock, so no statement here can reach one on sale.
            await tx.product.deleteMany({ where: { id, orgId, putOnSaleAt: null } });
            return { removed: true };
        }));
    }

    /**
     * Put on sale (listing-drafts D12), outside the quiet scope: the draft is read under its lock against the
     * minimum, and a complete one gets its slug from the name it has now, `putOnSaleAt`, and the first price
     * history row from the trigger. A slug race aborts the transaction, so the whole of it runs again with the
     * next candidate, as `createProduct` does.
     */
    async putOnSale(id: string, orgId: string, seenVersion: number, editor: ProductEditor, startListings: readonly string[] = []): Promise<PutOnSaleWritten> {
        for (let attempt = 0; ; attempt++) {
            try {
                const result = await this.putOnSaleOnce(id, orgId, seenVersion, editor, attempt, startListings);
                // The draft's earlier saves ran quiet: no cached read of a child table alone is left stale.
                if (result.status === "onSale") noteTables(QUIET_TABLES);
                return result;
            } catch (error) {
                if (isUniqueViolation(error, "slug") && attempt < 25) continue;
                throw error;
            }
        }
    }

    private async putOnSaleOnce(id: string, orgId: string, seenVersion: number, editor: ProductEditor, attempt: number, startListings: readonly string[]): Promise<PutOnSaleWritten> {
        return await prisma.$transaction(async (tx) => {
            const locked = await this.lockDraft(tx, id, orgId);
            if (!locked) throw await this.noDraft(tx, id, orgId, DRAFT_MESSAGE.ALREADY_ON_SALE);
            if (locked.version !== seenVersion) throw await this.versionConflict(tx, id, orgId, editor.userId, true);
            const row = await tx.product.findUniqueOrThrow({
                where: { id },
                select: {
                    name: true, description: true, keyFeatures: true, categoryId: true, price: true, weight: true, thumbnail: true,
                    stockLocations: { select: { quantity: true } },
                    media: { select: { kind: true, assetId: true } },
                },
            });
            const missing = saleMinimum(row, row.stockLocations.length);
            if (missing.length > 0) return { status: "missing", missing, clearedMarks: {} };
            // Free names first, so a busy name does not spend the retries; the unique index still settles a race.
            const candidates = slugCandidates(row.name!);
            const base = candidates.next().value as string;
            const taken = new Set((await tx.product.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } })).map((p) => p.slug));
            let slug = base;
            for (let skip = 0; taken.has(slug) || skip < attempt; skip++) slug = candidates.next().value as string;
            const now = new Date();
            const moved = await tx.product.updateMany({
                where: { id, orgId, putOnSaleAt: null },
                data: { slug, putOnSaleAt: now, draftStep: null, suggestionMarks: {}, version: { increment: 1 }, lastEditedById: editor.userId, lastEditedAt: now, teamEditedAt: editor.team ? now : null },
            });
            if (moved.count !== 1) throw await this.versionConflict(tx, id, orgId, editor.userId, true);
            // Same transaction: a sale never loses its marketplace start (sale-preview D2).
            if (startListings.length > 0) await enqueue(tx, startListingsSpec, { orgId, productId: id, channels: [...startListings] });
            // A draft's photographs were left untagged (Q34); an image on a product on sale is a product photograph.
            const assetIds = row.media.flatMap((m) => (m.kind === "IMAGE" && m.assetId ? [m.assetId] : []));
            await mediaAssetRepository.addTag(assetIds, MEDIA_TAG.PRODUCT, orgId, tx);
            await stockRepository.announce([id], tx);
            return {
                status: "onSale",
                clearedMarks: asMarks(locked.suggestionMarks),
                current: { name: row.name, description: row.description, keyFeatures: row.keyFeatures, categoryId: row.categoryId },
                product: {
                    id, slug, name: row.name!, price: row.price!, thumbnail: row.thumbnail!, version: seenVersion + 1,
                    stock: row.stockLocations.reduce((sum, s) => sum + s.quantity, 0),
                },
            };
        });
    }

    private async insertProductIn(
        tx: Prisma.TransactionClient,
        slug: string,
        data: ProductPersistInput,
        archivedAt: Date | null,
        editor?: ProductEditor,
    ) {
        const media = mediaWrite(data.media);
        const now = new Date();
        {
        const mediaRows = await withAssetIds(media.rows, data.orgId, tx);
        const product = await tx.product.create({
            data: {
                slug,
                name: data.name,
                description: data.description || "",
                price: data.price,
                currency: data.currency || "INR",
                orgId: data.orgId,
                categoryId: data.categoryId,
                tags: data.tags || [],
                flags: data.flags || [],
                thumbnail: media.thumbnail,
                media: { create: mediaRows },
                sku: blankToNull(data.sku),
                ...listingIdentity(data),
                lowStockThreshold: data.lowStockThreshold || 10,
                weight: data.weight,
                // Resolved on save and server-owned; the form never sends them
                // (listing-vocabulary/categories D1b, inherited-facts D2).
                productType: data.productType,
                kind: blankToNull(data.kind ?? undefined),
                familyId: data.familyId ?? null,
                brandId: data.brandId ?? null,
                archivedAt,
                // A team create marks the product as the team's from its first save (product-form D11).
                ...(editor ? { lastEditedById: editor.userId, lastEditedAt: now, teamEditedAt: editor.team ? now : null } : {}),
            },
            include: {
                category: {
                    select: {
                        name: true,
                    },
                },
            },
        });
        // Quantities live only on the join rows (stock-locations D3); a new product has seen
        // nothing, so every row is a creation and zero rows are dropped ("not stocked here").
        await stockRepository.adjust(product.id, data.stockLocations, tx);
        // The answers live in the value rows, written in this transaction (listing-model/dynamic-form Q16).
        await productValueRepository.writeAnswersIn(tx, product.id, { facts: data.facts, measurements: data.measurements, weight: data.weight });
        return product;
        }
    }

    /**
     * Delete product
     */
    async deleteProduct(id: string) {
        await prisma.product.delete({
            where: { id },
        });
    }

    /**
     * Archive a product, or restore it (ADR-0029). `archivedAt` is server-owned
     * and never arrives from a request body (Invariant 4), so it is set here from a
     * clock rather than passed through.
     *
     * The stock row lock is the point of the transaction. Archiving is a one-row
     * update that needs no transaction of its own, but the order path locks these same
     * rows when it reserves stock, and `assertOnSale` runs behind that lock — so
     * taking it here makes a withdrawal and a checkout serialise instead of
     * interleaving. Whichever gets the lock wins, and the other sees the result.
     *
     * `guard` runs *after* the lock for the same reason: a check made in front of it
     * is a read-then-write, and whatever it was looking for can commit in the gap
     * (Invariant 6). Opening a bidding event takes this same lock, so the caller's
     * bidding check only means anything from in here.
     */
    async setArchived(
        id: string,
        archivedAt: Date | null,
        adminId: string,
        guard?: (tx: Prisma.TransactionClient) => Promise<void>
    ) {
        return await prisma.$transaction(async (tx) => {
            await stockRepository.lockAll(id, tx);
            if (guard) await guard(tx);
            const product = (await oneWithAnswers(await tx.product.update({
                where: { id },
                data: { archivedAt },
                select: PRODUCT_DETAILS_SELECT,
            }), tx))!;
            // In-transaction, so the trail cannot record a withdrawal that rolled back
            // (ADR-0021). `adminId` is the org membership's user, re-read by
            // `resolveOrgScope` rather than taken from the token claim.
            await recordAdminActionIn(tx, {
                adminId,
                action: archivedAt ? PRODUCT_AUDIT_ACTION.ARCHIVED : PRODUCT_AUDIT_ACTION.RESTORED,
                resource: "Product",
                resourceId: id,
                metadata: { name: product.name },
            });
            // Archived sells nowhere, restored sells again: its marketplaces hear either way (inventory-sync Q6).
            await enqueue(tx, pushStockSpec, { productId: id, soldOut: archivedAt !== null });
            return product;
        });
    }

    async updateProduct(id: string, data: ProductPersistInput & { seenVersion: number }, editor: ProductEditor) {
        // Fields are enumerated, not spread: `data` originates from a request body,
        // so spreading it would let any writable column through. `slug` is absent
        // deliberately — it is generated once at creation and then frozen, because
        // changing it would 404 every existing link to the product.
        // Stock is NOT replaced wholesale any more: each row is compared against what the
        // editor saw, so a sale that landed while the form was open is refused, not undone.
        // The gallery is replaced wholesale in the same transaction as `thumbnail`, so
        // no ordering, insertion, or removal can commit having left the cache pointing
        // at a row that is gone (D4b). Removing the cover without designating another
        // never reaches here — the payload fails validation first, which is what A12's
        // refusal is (D4c).
        const media = mediaWrite(data.media);
        let product;
        try {
            product = await prisma.$transaction(async (tx) => {
            // The version compare-and-set comes first, so a stale form moves no stock, media or field
            // (product-form D6). A shop save clears the team's mark; a team save sets it (D7).
            const now = new Date();
            const claimed = await tx.product.updateMany({
                where: { id, orgId: data.orgId, version: data.seenVersion },
                data: {
                    version: { increment: 1 },
                    lastEditedById: editor.userId,
                    lastEditedAt: now,
                    teamEditedAt: editor.team ? now : null,
                },
            });
            if (claimed.count === 0) throw await this.versionConflict(tx, id, data.orgId, editor.userId);
            await stockRepository.adjust(id, data.stockLocations, tx);
            await tx.productMedia.deleteMany({ where: { productId: id } });
            const mediaRows = await withAssetIds(media.rows, data.orgId, tx);
            return tx.product.update({
                where: { id },
                data: {
                    name: data.name,
                    description: data.description,
                    price: data.price,
                    currency: data.currency,
                    orgId: data.orgId,
                    categoryId: data.categoryId,
                    tags: data.tags,
                    flags: data.flags,
                    thumbnail: media.thumbnail,
                    media: { create: mediaRows },
                    sku: blankToNull(data.sku),
                    ...listingIdentity(data),
                    lowStockThreshold: data.lowStockThreshold,
                    weight: data.weight,
                    // Symmetric with create (Invariant 4): an update that whitelists
                    // less than its create is how a field becomes unsettable.
                    productType: data.productType,
                    kind: blankToNull(data.kind ?? undefined),
                    familyId: data.familyId ?? null,
                    brandId: data.brandId ?? null,
                    // Saving a product on sale counts as checking what it still marks (ai-listing-assist Q7, D15).
                    suggestionMarks: {},
                },
            }).then(async (updated) => {
                await productValueRepository.writeAnswersIn(tx, id, { facts: data.facts, measurements: data.measurements, weight: data.weight });
                return updated;
            });
            });
        } catch (error) {
            if (isUniqueViolation(error, "sku")) {
                throw await this.skuConflictError(data.orgId, data.sku);
            }
            throw error;
        }
        if (!product) {
            throw new NotFoundError("Product not found");
        }
        return product;
    }


  /** Why a save from a seen version was refused: who saved since, and when (product-form D7). */
  private async versionConflict(tx: Prisma.TransactionClient, id: string, orgId: string, viewerId: string, draft = false) {
    const current = await tx.product.findFirst({
      where: { id, orgId },
      select: { lastEditedById: true, lastEditedAt: true, teamEditedAt: true, lastEditedBy: { select: { name: true } } },
    });
    if (!current) return new NotFoundError("Product not found");
    return new ConflictError(
      versionConflictMessage({ ...current, lastEditedByName: current.lastEditedBy?.name ?? null }, viewerId, new Date(), draft),
      { field: VERSION_FIELD },
    );
  }

  /** Writes each product's facts whole, all-or-nothing, in the value rows (dynamic-form Q16). */
  async replaceFacts(rows: Array<{ id: string; facts: Record<string, unknown> }>): Promise<void> {
    await prisma.$transaction(async (tx) => {
      // Locked before reading what each holds, so a save landing between the read and this write is not undone (review S3).
      const locked = await tx.$queryRaw<Array<{ id: string; weight: number | null }>>`SELECT id, weight FROM "Product" WHERE id = ANY(${rows.map((r) => r.id)}::text[]) ORDER BY id FOR UPDATE`;
      const held = await productValueRepository.answersFor(rows.map((r) => r.id), tx);
      const weights = new Map(locked.map((p) => [p.id, p.weight]));
      for (const { id, facts } of rows) {
        await productValueRepository.writeAnswersIn(tx, id, { facts, measurements: held.get(id)?.measurements ?? {}, weight: weights.get(id) ?? null });
      }
    });
  }

  /**
  /**
   * A bulk import's rows, all-or-nothing in one transaction. The uploader is the editor of every
   * row, as a form save would make them (own-store/bulk-sheet D10): an update moves the version, so
   * a form open on that product is refused on save and rebases.
   */
  async importBulk(
    products: Prisma.ProductCreateManyInput[],
    updates: Prisma.ProductCreateManyInput[],
    media: Prisma.ProductMediaCreateManyInput[],
    stock: Prisma.ProductStockCreateManyInput[],
    editor?: ProductEditor,
    answers: ReadonlyArray<{ id: string; facts: unknown; measurements: unknown; weight: number | null }> = [],
  ): Promise<void> {
    const now = new Date();
    const edited = editor ? { lastEditedById: editor.userId, lastEditedAt: now, teamEditedAt: editor.team ? now : null } : {};
    await prisma.$transaction(async (tx) => {
      if (products.length) await tx.product.createMany({ data: products.map((row) => ({ ...row, ...edited })) });

      // An update is a full replace, the same semantics the admin form's edit has: the sheet
      // row is the product now. `slug` is absent from the data — it is the product's own, and
      // changing it would break every link to it.
      for (const row of updates) {
        const { id, slug: _slug, version: _version, ...data } = row;
        await tx.product.update({ where: { id }, data: { ...data, ...edited, version: { increment: 1 } } });
      }

      // The gallery and the stock are replaced wholesale for an updated product, in the same
      // transaction, so nothing can commit with `thumbnail` pointing at a row that is gone.
      const ids = updates.map((row) => row.id as string);
      if (ids.length) await tx.productMedia.deleteMany({ where: { productId: { in: ids } } });
      if (media.length) await tx.productMedia.createMany({ data: media });
      // Tagged per shop: a row's product names the org whose photographs it may tag (media-tags D3, R5).
      const orgOf = new Map([...products, ...updates].map((row) => [row.id as string, row.orgId]));
      const byOrg = new Map<string, string[]>();
      for (const row of media) {
        const org = orgOf.get(row.productId);
        if (row.kind === "IMAGE" && row.assetId && org) byOrg.set(org, [...(byOrg.get(org) ?? []), row.assetId]);
      }
      for (const [org, ids] of byOrg) await mediaAssetRepository.addTag(ids, MEDIA_TAG.PRODUCT, org, tx);
      await stockRepository.setForImport(ids, stock, tx);
      // Each product's answers in the value rows, in the sheet's transaction (dynamic-form Q16).
      for (const a of answers) await productValueRepository.writeAnswersIn(tx, a.id, a);
    });
  }

  /** The backfill's late link (media-library D3), which tags the photograph as every other gallery link does (media-tags D3). */
  async linkMediaAsset(id: string, assetId: string, orgId: string): Promise<void> {
    await prisma.productMedia.update({ where: { id }, data: { assetId } });
    await mediaAssetRepository.addTag([assetId], MEDIA_TAG.PRODUCT, orgId);
  }

  /**
   * A bulk price edit as one statement (Q29): every selected row is locked, its new price worked
   * out in SQL, and written only where it is in range, different and allowed. Each row comes back
   * with its before, after and verdict, so the caller can say why one was left. The edit moves the
   * version as a form save does, so a form open on the product is refused rather than undoing it.
   */
  async bulkSetPriceIn(tx: Prisma.TransactionClient, scope: BulkScope, ids: readonly string[], change: BulkPriceChange, editor: ProductEditor, now: Date) {
    const after =
      change.mode === BULK_PRICE_MODE.SET
        ? Prisma.sql`${change.pricePaise}::bigint`
        : change.mode === BULK_PRICE_MODE.AMOUNT
          ? Prisma.sql`(price::bigint + ${change.deltaPaise}::bigint)`
          // numeric is exact decimal and ROUND on it is half away from zero.
          : Prisma.sql`ROUND(price::numeric * (100 + ${change.percent}::numeric) / 100)::bigint`;
    return await tx.$queryRaw<Array<{ id: string; orgId: string; before: number; after: bigint; archived: boolean; updated: boolean }>>`
      WITH cand AS (
        SELECT id, "orgId", price AS before, ${after} AS after, "archivedAt" IS NOT NULL AS archived
        FROM "Product" WHERE id = ANY(${[...ids]}::text[]) ${orgClause(scope)} FOR UPDATE
      ), upd AS (
        UPDATE "Product" p SET price = c.after::int,
          -- mrpAfterPriceChange in SQL: moves with a price that is its MRP, keeps a gap, never none -> some.
          "mrpPaise" = CASE WHEN p."mrpPaise" IS NULL THEN NULL WHEN p."mrpPaise" = p.price THEN c.after::int ELSE GREATEST(p."mrpPaise", c.after::int) END,
          version = p.version + 1, "updatedAt" = ${now},
          "lastEditedById" = ${editor.userId}, "lastEditedAt" = ${now}, "teamEditedAt" = ${editor.team ? now : null}
        FROM cand c
        WHERE p.id = c.id AND c.after BETWEEN 1 AND ${MAX_PRICE_PAISE} AND c.after <> c.before
          AND (${!scope.excludeArchived} OR NOT c.archived)
        RETURNING p.id
      )
      SELECT c.id, c."orgId", c.before, c.after, c.archived, u.id IS NOT NULL AS updated
      FROM cand c LEFT JOIN upd u ON u.id = c.id`;
  }

  /**
   * Archive the selected products in one statement (ADR-0029), leaving out those `held` names (a
   * live bidding event), those already archived and drafts (listing-drafts D7). The caller has taken the stock locks first, as
   * `setArchived` does, so a checkout and a withdrawal serialise.
   */
  async bulkArchiveIn(tx: Prisma.TransactionClient, scope: BulkScope, ids: readonly string[], held: readonly string[], now: Date) {
    return await tx.$queryRaw<Array<{ id: string; orgId: string; name: string; wasArchived: boolean; updated: boolean }>>`
      WITH cand AS (
        SELECT id, "orgId", name, "archivedAt" IS NOT NULL AS "wasArchived"
        FROM "Product" WHERE id = ANY(${[...ids]}::text[]) AND "putOnSaleAt" IS NOT NULL ${orgClause(scope)} FOR UPDATE
      ), upd AS (
        UPDATE "Product" p SET "archivedAt" = ${now}, "updatedAt" = ${now}
        FROM cand c
        WHERE p.id = c.id AND NOT c."wasArchived" AND NOT (c.id = ANY(${[...held]}::text[]))
        RETURNING p.id
      )
      SELECT c.id, c."orgId", c.name, c."wasArchived", u.id IS NOT NULL AS updated
      FROM cand c LEFT JOIN upd u ON u.id = c.id`;
  }
}

/** A bulk command's reach: one shop's products, or (the team) any shop's. */
export interface BulkScope {
  orgId: string | null;
  /** The team leaves archived products alone (ADR-0029); a shop may still edit its own. */
  excludeArchived: boolean;
}

const orgClause = (scope: BulkScope) => (scope.orgId ? Prisma.sql`AND "orgId" = ${scope.orgId}` : Prisma.empty);

export const adminProductsRepository = new AdminProductsRepository();
