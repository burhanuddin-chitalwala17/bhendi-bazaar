import { productsService } from "@server/catalog/admin.product.service";
import type { BatchProductBasis } from "@server/catalog/product-batch.types";
import { ConflictError, NotFoundError } from "@server/shared/domain-error";
import { listingQuestionsService } from "../listing-questions.service";
import { MEASURE_ANSWER, type ListingQuestion } from "../listing-questions.types";
import { batchAnswerRepository, type AppliedProduct } from "./batch-answer.repository";
import { batchRepository } from "./batch.repository";
import { answerFits, ownAnswers, restoredValue, type OwnAnswer, type StoredAnswers } from "./batch-questions";
import { refusalOf, refused, selectedFrom } from "./selection";
import {
  BATCH_MESSAGE, PRODUCT_REFUSAL,
  type BatchAnswerResult, type BatchSkipResult, type BatchUndoResult, type ProductOutcomeDTO,
} from "./batch.types";

/**
 * Applying one answer across a batch's products, and undoing it (bulk-photo-drop D7, R7, Q10). Every product is written by
 * catalog's draft save with the version the device saw, one product per transaction, so one changed elsewhere is refused on
 * its own and the others still change (H4). The record of what each product held lets the last apply be put back.
 */

const isMeasure = (question: { answer: ListingQuestion["answer"] }) => question.answer === MEASURE_ANSWER;

/** What the product held for this question, with who gave it: null when nothing. */
function held(product: BatchProductBasis, question: { key: string; answer: ListingQuestion["answer"] }): AppliedProduct["previous"] {
  const entry = ((isMeasure(question) ? product.measurements : product.facts) as StoredAnswers)[question.key];
  const value = entry?.value;
  return entry && (typeof value === "string" || typeof value === "number" || typeof value === "boolean") ? { value, origin: entry.origin ?? "product" } : null;
}

/** One save changing one answer: the product's own answers with this one set, the rest left as the save refills them. */
async function write(orgId: string, userId: string, product: { id: string; seenVersion: number }, basis: BatchProductBasis, question: { key: string; answer: ListingQuestion["answer"] }, value: OwnAnswer | null): Promise<number> {
  const stored = (isMeasure(question) ? basis.measurements : basis.facts) as StoredAnswers;
  const other = (isMeasure(question) ? basis.facts : basis.measurements) as StoredAnswers;
  const mine = ownAnswers(stored, question.key, value);
  const rest = ownAnswers(other);
  const saved = await productsService.saveDraft(product.id, orgId, {
    seenVersion: product.seenVersion,
    facts: (isMeasure(question) ? rest : mine) as never,
    measurements: (isMeasure(question) ? mine : rest) as never,
  }, { userId, team: false });
  return saved.version;
}

export const answerService = {
  /** `POST …/answers` with `mode: "apply"`: the answer to each ticked product; one refused never stops the rest. */
  async apply(orgId: string, userId: string, batchId: string, factKey: string, answer: OwnAnswer, products: ReadonlyArray<{ productId: string; seenVersion: number }>, activeSeconds?: number): Promise<BatchAnswerResult> {
    const basis = await selectedFrom(orgId, batchId, products.map((p) => p.productId));
    const drafts = [...basis.values()].filter((p) => !p.onSale);
    const asked = await listingQuestionsService.forProducts(orgId, drafts.map((p) => ({ id: p.id, productType: p.productType, kind: p.kind, facts: p.facts, measurements: p.measurements })));

    const outcomes: ProductOutcomeDTO[] = [];
    const applied: AppliedProduct[] = [];
    for (const chosen of products) {
      const product = basis.get(chosen.productId);
      if (!product) { outcomes.push(refused(chosen.productId, null, PRODUCT_REFUSAL.GONE)); continue; }
      if (product.onSale) { outcomes.push(refused(product.id, product.name, PRODUCT_REFUSAL.CHANGED)); continue; }
      const question = asked.get(product.id)?.questions.find((q) => q.key === factKey);
      if (!question) { outcomes.push(refused(product.id, product.name, PRODUCT_REFUSAL.NOT_ASKED)); continue; }
      if (!answerFits(question, answer)) { outcomes.push(refused(product.id, product.name, PRODUCT_REFUSAL.INVALID)); continue; }
      try {
        const version = await write(orgId, userId, { id: chosen.productId, seenVersion: chosen.seenVersion }, product, question, answer);
        applied.push({ productId: product.id, measure: isMeasure(question), previous: held(product, question), version });
        outcomes.push({ productId: product.id, name: product.name, status: "applied", version });
      } catch (error) {
        outcomes.push(refused(product.id, product.name, refusalOf(error, "answer")));
      }
    }
    const answerId = applied.length > 0 ? await batchAnswerRepository.recordApply(orgId, batchId, factKey, answer, applied) : null;
    const version = await batchRepository.touch(orgId, batchId, activeSeconds);
    if (version === null) throw new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
    return { answerId, applied: applied.length, products: outcomes, version };
  },

  /** `mode: "skip"` ("Not sure"): nothing is written to any product; the card leaves the queue for these, and each product's own question stays open. */
  async skip(orgId: string, batchId: string, factKey: string, productIds: readonly string[], activeSeconds?: number): Promise<BatchSkipResult> {
    await selectedFrom(orgId, batchId, productIds);
    if (!(await batchAnswerRepository.recordSkip(orgId, batchId, factKey, productIds))) throw new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
    const version = await batchRepository.touch(orgId, batchId, activeSeconds);
    if (version === null) throw new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
    return { version };
  },

  /**
   * `POST …/answers/[answerId]/undo`: the batch's last apply only, once. Each product is put back by the same save, against
   * the version its apply returned, so a product changed or put on sale since is reported and left alone (Q10, H4).
   */
  async undo(orgId: string, userId: string, batchId: string, answerId: string, activeSeconds?: number): Promise<BatchUndoResult> {
    const claim = await batchAnswerRepository.claimUndo(orgId, batchId, answerId, new Date());
    if (claim.kind === "notFound") throw new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
    if (claim.kind === "notLast") throw new ConflictError(BATCH_MESSAGE.NO_UNDO);
    if (claim.kind === "already") throw new ConflictError(BATCH_MESSAGE.NO_UNDO);
    let basis: Map<string, BatchProductBasis>;
    let asked: Awaited<ReturnType<typeof listingQuestionsService.forProducts>>;
    try {
      basis = await selectedFrom(orgId, batchId, claim.products.map((p) => p.productId));
      asked = await listingQuestionsService.forProducts(orgId, [...basis.values()].filter((p) => !p.onSale).map((p) => ({ id: p.id, productType: p.productType, kind: p.kind, facts: p.facts, measurements: p.measurements })));
    } catch (error) {
      // Nothing was written yet, so the shop keeps its one Undo.
      await batchAnswerRepository.releaseUndo(answerId);
      throw error;
    }
    const outcomes: ProductOutcomeDTO[] = [];
    let undone = 0;
    for (const recorded of claim.products) {
      const product = basis.get(recorded.productId);
      if (!product) { outcomes.push(refused(recorded.productId, null, PRODUCT_REFUSAL.GONE)); continue; }
      if (product.onSale) { outcomes.push(refused(product.id, product.name, PRODUCT_REFUSAL.CHANGED)); continue; }
      // The question may be answered now, so it is read from the type, not from what is still open.
      const question = asked.get(product.id)?.questions.find((q) => q.key === claim.factKey) ?? { key: claim.factKey, answer: recorded.measure ? MEASURE_ANSWER : ("text" as const) };
      try {
        const version = await write(orgId, userId, { id: product.id, seenVersion: recorded.version }, product, question, restoredValue(recorded.previous));
        undone += 1;
        outcomes.push({ productId: product.id, name: product.name, status: "applied", version });
      } catch (error) {
        outcomes.push(refused(product.id, product.name, refusalOf(error, "undo")));
      }
    }
    const version = await batchRepository.touch(orgId, batchId, activeSeconds);
    if (version === null) throw new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
    return { answerId, undone, products: outcomes, version };
  },
};
