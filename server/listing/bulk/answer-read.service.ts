import { DomainError, NotFoundError } from "@server/shared/domain-error";
import { prisma } from "@server/shared/prisma";
import { writingService } from "@server/content/writing.service";
import { writingPort } from "@server/content/writing/port";
import { SpendRefused, spendGuard } from "@server/content/writing/spend-guard";
import { WRITING_PURPOSE, WritingFailure } from "@server/content/writing/writing.types";
import { ANSWER, FACT_DECLARATIONS, type FactKey } from "../listing-facts";
import { listingValueRepository } from "../listing-value.repository";
import { batchReadRepository } from "./batch.read.repository";
import { batchRepository } from "./batch.repository";
import { BATCH_MESSAGE, BATCH_STATE, type BatchReadResult } from "./batch.types";

/**
 * A typed "Other" on a card, read as one of the fact's permitted answers (bulk-photo-drop D7, Q17). One short text and the closed
 * list in, the keys it names out: a seller waits, so the standard tier. It counts in money, never as a product, and the batch's
 * own `Writing` subject carries it. Chips never come here, so they work with AI listing off (D12).
 */

const subjectOf = (batchId: string) => `batch:${batchId}`;

export const answerReadService = {
  async read(orgId: string, batchId: string, factKey: string, text: string, signal: AbortSignal, activeSeconds?: number): Promise<BatchReadResult> {
    const batch = await batchReadRepository.membersOf(orgId, batchId);
    if (!batch || (batch.state !== BATCH_STATE.MAKING && batch.state !== BATCH_STATE.QUEUE)) throw new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
    const declaration = FACT_DECLARATIONS[factKey as FactKey];
    if (!declaration || declaration.answer !== ANSWER.CHOICE || !declaration.list) throw new DomainError(BATCH_MESSAGE.CANNOT_READ, { field: "factKey" });
    const options = (await listingValueRepository.byLists([declaration.list], orgId))[declaration.list] ?? [];
    if (options.length === 0) throw new DomainError(BATCH_MESSAGE.CANNOT_READ, { field: "factKey" });

    const subjectKey = subjectOf(batchId);
    try {
      const prepared = await writingPort.prepare({
        purpose: WRITING_PURPOSE.ANSWER_READ, orgId, subjectKey, attempt: await writingService.nextAttempt(orgId, subjectKey, WRITING_PURPOSE.ANSWER_READ),
        input: { notes: text, fact: declaration.label, categories: options.map((o) => ({ id: o.key, path: o.label })) }, imageAssetIds: [],
      });
      const reserved = await prisma.$transaction((tx) => spendGuard.reserve(tx, prepared));
      const { reply } = await writingPort.runAnswerRead(prepared, reserved, signal);
      await batchRepository.touch(orgId, batchId, activeSeconds);
      // Two answers named is a guess between them: the seller picks (B5 Terminal error).
      const match = reply.keys.length === 1 ? (options.find((o) => o.key === reply.keys[0]) ?? null) : null;
      return { match: match && { key: match.key, label: match.label } };
    } catch (error) {
      if (error instanceof SpendRefused) throw new DomainError(BATCH_MESSAGE.READ_PAUSED, { status: 429 });
      if (error instanceof WritingFailure) throw new DomainError(BATCH_MESSAGE.READ_FAILED, { status: 503 });
      throw error;
    }
  },
};
