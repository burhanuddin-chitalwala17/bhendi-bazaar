import { mediaAssetService } from "@server/catalog/media-asset.service";
import { mediaBulkService } from "@server/catalog/media-bulk.service";
import { productService } from "@server/catalog/product.service";
import type { BatchProductSummary } from "@server/catalog/product-batch.types";
import { listingQuestionsService } from "../listing-questions.service";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { batchRepository } from "./batch.repository";
import { batchReadRepository, type OpenBatch } from "./batch.read.repository";
import { reportsFinished, rowState, summarise, toFinish, toGroupDTO } from "./batch-queue";
import { buildCards, buildValueCards, lastApplyOf, rowQuestionOf, skipsOf, type CardProduct } from "./batch-questions";
import {
  BATCH_MESSAGE, BATCH_STATE, PHOTO_STATE,
  type BatchCloseDTO, type BatchCurrentDTO, type BatchGroupDTO, type BatchLineDTO, type BatchOfDTO, type BatchPhotoInput,
  type BatchPhotoReport, type BatchRowDTO, type RowQuestionDTO, type BatchStartDTO, type ListingBatchDTO,
} from "./batch.types";

export { toGroupDTO } from "./batch-queue";

/** Rows from groups and products: one place, so the read, the summary and Finish agree (A5). */
function rowsOf(groups: BatchGroupDTO[], products: Map<string, BatchProductSummary>, questions: ReadonlyMap<string, RowQuestionDTO[]> = new Map()): BatchRowDTO[] {
  return groups.map((group) => {
    const product = group.productId ? (products.get(group.productId) ?? null) : null;
    return {
      group, product, state: rowState(group, product), missing: product && !product.onSale ? product.missing : [],
      questions: product && !product.onSale && group.productId ? (questions.get(group.productId) ?? []) : [],
    };
  });
}

async function readRows(orgId: string, batch: OpenBatch): Promise<BatchRowDTO[]> {
  const groups = batch.groups.map(toGroupDTO);
  const ids = groups.flatMap((g) => (g.productId ? [g.productId] : []));
  return rowsOf(groups, ids.length > 0 ? await productService.batchSummaries(orgId, ids) : new Map());
}

/** The photographs' stored URLs, for the screens that show them (B1, B3); the queue shows its products' own, so it asks for none. */
async function photoRefs(orgId: string, batch: OpenBatch): Promise<Map<string, string>> {
  const early = batch.state === BATCH_STATE.UPLOADING || batch.state === BATCH_STATE.SORTING || batch.state === BATCH_STATE.GROUPED;
  const ids = [...new Set(batch.photos.flatMap((photo) => (photo.assetId ? [photo.assetId] : [])))];
  return early && ids.length > 0 ? await mediaBulkService.imageRefs(orgId, ids) : new Map();
}

/**
 * The queue in full (D6, D7): the rows, each draft's own questions, the cards asked of several, and the last apply. One read
 * of the products with their answers, one of the questions' types, registers and lists for all of them, one of the answer log.
 */
async function readQueue(orgId: string, batch: OpenBatch) {
  const groups = batch.groups.map(toGroupDTO);
  const ids = groups.flatMap((g) => (g.productId ? [g.productId] : []));
  if (ids.length === 0) return { rows: rowsOf(groups, new Map()), questionCards: [], valueCards: [], lastApply: null };
  const basis = await productService.batchBasis(orgId, ids);
  const drafts = [...basis.values()].filter((p) => !p.onSale);
  const [asked, log] = await Promise.all([
    listingQuestionsService.forProducts(orgId, drafts.map((p) => ({ id: p.id, productType: p.productType, kind: p.kind, facts: p.facts, measurements: p.measurements }))),
    batchReadRepository.answersOf(batch.id),
  ]);
  const own = new Map([...asked].map(([id, dto]) => [id, dto.questions]));
  const cards: CardProduct[] = groups.flatMap((g) => {
    const p = g.productId ? basis.get(g.productId) : undefined;
    return p && !p.onSale ? [{ productId: p.id, name: p.name, version: p.version, familyKey: g.familyKey, questions: own.get(p.id) ?? [], missing: p.missing }] : [];
  });
  const questions = new Map([...own].map(([id, list]) => [id, list.map(rowQuestionOf)]));
  return {
    rows: rowsOf(groups, basis, questions),
    questionCards: buildCards(cards, skipsOf(log)), valueCards: buildValueCards(cards), lastApply: lastApplyOf(log),
  };
}

/**
 * Listing's batch: the shop's one open pile of photos on its way to products (bulk-photo-drop D1). Every command is
 * scoped by the org; another shop's batch is a 404, never a hint it exists.
 */
export const batchService = {
  /**
   * Opens a batch, or returns the one already open (A11). An open batch that reports finished is finished first, in
   * its own transaction, then a new one is made (D1); a racing create returns the winner.
   */
  async start(orgId: string): Promise<BatchStartDTO> {
    const open = await batchReadRepository.readOpen(orgId);
    if (open && open.state === BATCH_STATE.QUEUE) {
      const rows = await readRows(orgId, open);
      if (reportsFinished(open.state, rows)) await batchRepository.move(orgId, open.id, BATCH_STATE.QUEUE, BATCH_STATE.FINISHED);
    }
    const { batch, created } = await batchRepository.create(orgId);
    return { ...batch, created };
  },

  /**
   * The queue read (D6). With `since` equal to the batch's version it is one statement and says "unchanged"; otherwise
   * the batch in full. It reports `finished` and writes nothing.
   */
  async current(orgId: string, since?: number): Promise<BatchCurrentDTO> {
    if (since !== undefined && since >= 0) {
      const head = await batchReadRepository.openHead(orgId);
      if (!head) return { batch: null };
      if (head.version === since) return { unchanged: true, version: head.version };
    }
    const batch = await batchReadRepository.readOpen(orgId);
    if (!batch) return { batch: null };
    const { rows, questionCards, valueCards, lastApply } = await readQueue(orgId, batch);
    const refs = await photoRefs(orgId, batch);
    const dto: ListingBatchDTO = {
      id: batch.id, state: batch.state, version: batch.version, startedAt: batch.startedAt, photosPicked: batch.photosPicked,
      photos: batch.photos.map((photo) => ({ ...photo, ref: photo.assetId ? (refs.get(photo.assetId) ?? null) : null })),
      sort: { requestedAt: batch.sortRequestedAt, startedAt: batch.sortStartedAt, failedReason: batch.sortFailedReason, attempts: batch.sortAttempts },
      rows, summary: summarise(rows), questionCards, valueCards, lastApply,
      finished: reportsFinished(batch.state, rows), closeRequested: batch.closeRequestedAt !== null,
    };
    return { batch: dto };
  },

  /**
   * Finishes the batch when every product in it is on sale or removed (D1): called by the commands that can cause it, never
   * by a read. True when it is finished now.
   */
  async finishIfDone(orgId: string, batchId: string): Promise<boolean> {
    const open = await batchReadRepository.readOpen(orgId);
    if (!open || open.id !== batchId || open.state !== BATCH_STATE.QUEUE) return false;
    if (!reportsFinished(open.state, await readRows(orgId, open))) return false;
    return await batchRepository.move(orgId, batchId, BATCH_STATE.QUEUE, BATCH_STATE.FINISHED);
  },

  /** B9: the line for the Drafts list and home. Light: the batch and its groups' product ids, no product read until there are drafts. */
  async line(orgId: string): Promise<BatchLineDTO | null> {
    const batch = await batchReadRepository.openLine(orgId);
    if (!batch) return null;
    const ids = batch.groups.flatMap((g) => (g.productId ? [g.productId] : []));
    // The line reads no suggestion state, so a draft still being written counts as one to finish: it is.
    let toFinishCount: number | null = null;
    if (ids.length > 0) {
      const products = await productService.batchSummaries(orgId, ids);
      toFinishCount = toFinish(batch.groups.map((g) => ({ state: rowState({ productId: g.productId, suggestion: "DONE" }, g.productId ? (products.get(g.productId) ?? null) : null) })));
    }
    return { batchId: batch.id, state: batch.state, startedAt: batch.startedAt, toFinish: toFinishCount, sortFailed: batch.sortFailedReason !== null };
  },

  /** R14: which batch each draft came from. A product with none is absent. Reads only this shop's batches. */
  async batchOf(orgId: string, productIds: readonly string[]): Promise<Map<string, BatchOfDTO>> {
    const rows = await batchReadRepository.byProducts(orgId, productIds);
    return new Map(rows.flatMap((r) => (r.productId ? [[r.productId, {
      batchId: r.batch.id, startedAt: r.batch.startedAt, open: r.batch.closedAt === null && r.batch.state !== BATCH_STATE.FINISHED,
    }] as const] : [])));
  },

  /** Registers every picked file on the batch (D2). More than 50 in all is refused. */
  async registerPhotos(orgId: string, batchId: string, photos: readonly BatchPhotoInput[], activeSeconds?: number): Promise<{ photosPicked: number }> {
    const result = await batchRepository.registerPhotos(orgId, batchId, photos, activeSeconds);
    if (result.kind === "notFound") throw new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
    if (result.kind === "notOpen") throw new ConflictError(BATCH_MESSAGE.NOT_TAKING_PHOTOS);
    if (result.kind === "tooMany") throw new DomainError(BATCH_MESSAGE.TOO_MANY_PHOTOS, { field: "photos" });
    return { photosPicked: result.total };
  },

  /** One photo's outcome. An uploaded one must be a ready photograph of this shop's, never another's. */
  async reportPhoto(orgId: string, batchId: string, clientKey: string, report: BatchPhotoReport, activeSeconds?: number): Promise<void> {
    let assetId: string | null = null;
    if (report.state === PHOTO_STATE.UPLOADED) {
      const asset = await mediaAssetService.findReadyImage(orgId, { assetId: report.assetId });
      if (!asset) throw new NotFoundError(BATCH_MESSAGE.UNKNOWN_ASSET, { field: "assetId" });
      assetId = asset.id;
    }
    const result = await batchRepository.reportPhoto(orgId, batchId, clientKey, report.state, assetId, activeSeconds);
    if (result.kind === "notFound") throw new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
    if (result.kind === "notOpen") throw new ConflictError(BATCH_MESSAGE.NOT_TAKING_PHOTOS);
    if (result.kind === "noPhoto") throw new NotFoundError(BATCH_MESSAGE.PHOTO_NOT_FOUND);
  },

  /**
   * Close (D10). A queue that reports finished is finished instead (D1); one being made records the request; one
   * already closed answers success.
   */
  async close(orgId: string, batchId: string, activeSeconds?: number): Promise<BatchCloseDTO> {
    const open = await batchReadRepository.readOpen(orgId);
    if (open && open.id === batchId && open.state === BATCH_STATE.QUEUE && reportsFinished(open.state, await readRows(orgId, open))) {
      if (await batchRepository.move(orgId, batchId, BATCH_STATE.QUEUE, BATCH_STATE.FINISHED)) {
        return { state: BATCH_STATE.FINISHED, closed: true, closeRequested: false };
      }
    }
    const result = await batchRepository.close(orgId, batchId, new Date(), activeSeconds);
    if (result.kind === "notFound") throw new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
    if (result.kind === "requested") return { state: BATCH_STATE.MAKING, closed: false, closeRequested: true };
    return { state: result.state, closed: true, closeRequested: false };
  },
};
