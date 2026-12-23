import { featureAccessService } from "@server/subscriptions/feature-access.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { productMeasureService } from "../product-measure.service";
import { MADE_AS } from "../product-measure.types";
import { assistService } from "../assist/assist.service";
import { ASSIST_PROBLEM, ASSIST_REASON_PATH, ASSIST_REFUSAL, SUGGESTION_STATUS } from "../assist.types";

import { refusalReasonOf } from "../assist-refusal";
import { batchRepository } from "./batch.repository";
import { BATCH_MESSAGE, GROUP_SUGGESTION, NONE_REASON, type GroupSuggestionState } from "./batch.types";

/**
 * A batch draft's suggestion (bulk-photo-drop D5): the same ask a single product makes, run by a worker with no one waiting.
 * The ask id is the group's and the attempt, so a redelivered job replays the ask and pays once (H2). A limit reached ends the
 * row `NONE` with the reason, the draft still made (Q3, R12); anything else that fails ends it `FAILED`, "write it yourself".
 */

/** The reason a row has no suggestion, for the queue to word: a limit's code, or why the product could not be written for. */
type Ended = { suggestion: GroupSuggestionState; reason: string | null };

const askIdFor = (groupId: string, attempt: number) => `bulk:${groupId}:${attempt}`;

function endedBy(status: string): Ended {
  return status === SUGGESTION_STATUS.WRITTEN ? { suggestion: GROUP_SUGGESTION.DONE, reason: null } : { suggestion: GROUP_SUGGESTION.FAILED, reason: status };
}

/** How a thrown ask ends the row, or null when it is one to try again (the first call of this ask is still in flight). */
function endedByError(error: unknown): Ended | null {
  const limit = refusalReasonOf(error);
  if (limit) return { suggestion: GROUP_SUGGESTION.NONE, reason: limit };
  if (error instanceof DomainError && error.details?.some((d) => d.path === ASSIST_REASON_PATH && d.message === ASSIST_PROBLEM.NO_PHOTO)) return { suggestion: GROUP_SUGGESTION.NONE, reason: NONE_REASON.NO_PHOTO };
  if (error instanceof NotFoundError && error.message === "Product not found") return { suggestion: GROUP_SUGGESTION.NONE, reason: NONE_REASON.REMOVED };
  if (error instanceof DomainError && error.details?.some((d) => d.path === ASSIST_REASON_PATH && d.message === ASSIST_PROBLEM.ASK_IN_PROGRESS)) return null;
  return { suggestion: GROUP_SUGGESTION.FAILED, reason: "ERROR" };
}

export const suggestService = {
  /** The `listing.bulk-suggest` job. A settled row is left as it is, so a redelivery after the end does nothing. */
  async run(orgId: string, batchId: string, groupId: string, finalAttempt = false): Promise<void> {
    const claim = await batchRepository.claimSuggest(orgId, batchId, groupId, new Date());
    if (!claim) return;
    // The measure row is written after the make commits; a crash between the two leaves none, so the ask makes sure it is there.
    await productMeasureService.draftSaved({ productId: claim.productId, orgId, madeAs: MADE_AS.BULK });
    if (!(await featureAccessService.can(orgId, FEATURE.AI_LISTING))) {
      await batchRepository.settleSuggest(orgId, batchId, groupId, GROUP_SUGGESTION.NONE, ASSIST_REFUSAL.FEATURE_OFF);
      return;
    }
    let ended: Ended | null;
    try {
      const result = await assistService.suggestInBatch({ orgId, productId: claim.productId, askId: askIdFor(groupId, claim.attempt), notes: "" });
      ended = endedBy(result.status);
    } catch (error) {
      ended = endedByError(error);
      if (!ended) {
        if (!finalAttempt) throw error;
        ended = { suggestion: GROUP_SUGGESTION.FAILED, reason: "ERROR" };
      } else if (ended.reason === "ERROR" && !finalAttempt) {
        throw error;
      }
    }
    await batchRepository.settleSuggest(orgId, batchId, groupId, ended.suggestion, ended.reason);
  },

  /**
   * `POST [id]/groups/[groupId]/suggest` (AI listing): "Try again" on a row, as the single ask on that product, in the
   * request (D5). The row goes to Writing; the ask ends it. A limit answers 429 as it does on the form, and the row says why.
   */
  async retry(orgId: string, batchId: string, groupId: string, input: { askId: string; notes: string; arrivedAt: number; signal: AbortSignal }): Promise<{ suggestion: GroupSuggestionState; reason: string | null }> {
    const claim = await batchRepository.requestSuggestRetry(orgId, batchId, groupId, new Date());
    if (claim.kind === "notFound") throw new NotFoundError(BATCH_MESSAGE.NO_SUCH_GROUP);
    if (claim.kind === "cannotRetry") throw new ConflictError(BATCH_MESSAGE.CANNOT_RETRY);
    try {
      const result = await assistService.suggest({ orgId, productId: claim.productId, ...input });
      const ended = endedBy(result.status);
      await batchRepository.settleSuggest(orgId, batchId, groupId, ended.suggestion, ended.reason);
      return ended;
    } catch (error) {
      const ended = endedByError(error) ?? { suggestion: GROUP_SUGGESTION.FAILED, reason: "ERROR" };
      await batchRepository.settleSuggest(orgId, batchId, groupId, ended.suggestion, ended.reason);
      throw error;
    }
  },
};
