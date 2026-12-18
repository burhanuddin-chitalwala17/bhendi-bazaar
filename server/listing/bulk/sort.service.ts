import { categoryService } from "@server/catalog/category.service";
import { prisma } from "@server/shared/prisma";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { featureAccessService } from "@server/subscriptions/feature-access.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { writingPort, type PreparedWriting } from "@server/content/writing/port";
import { SpendRefused, spendGuard } from "@server/content/writing/spend-guard";
import {
  WRITING_FAILURE, WRITING_PURPOSE, WRITING_TIER, WritingFailure,
  type BulkGroupReply, type WritingRequest, type WritingTier,
} from "@server/content/writing/writing.types";
import { batchRepository, type GroupRow } from "./batch.repository";
import { toGroupDTO } from "./batch.service";
import { checkGroups, groupsFromReply, oneGroup, tidyGroup } from "./sort";
import {
  BATCH_MESSAGE, SORT_FAILURE, pausedBecause,
  type BatchGroupDTO, type BatchState, type BatchVersionDTO, type GroupWrite,
} from "./batch.types";

/**
 * Sorting a batch's photos into products, and the shop's edits to the result (bulk-photo-drop D3, D4). The call is made
 * in the worker, never inside a transaction: a short one claims the batch, the call runs outside any, a short one writes.
 */

function refusal(kind: string): DomainError {
  switch (kind) {
    case "notFound": return new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
    case "stillUploading": return new ConflictError(BATCH_MESSAGE.STILL_UPLOADING);
    case "noPhotos": return new ConflictError(BATCH_MESSAGE.NO_PHOTOS);
    case "noMoreTries": return new ConflictError(BATCH_MESSAGE.NO_MORE_TRIES);
    case "notGrouped": return new ConflictError(BATCH_MESSAGE.NOT_GROUPED);
    case "made": return new ConflictError(BATCH_MESSAGE.GROUPS_MADE);
    case "changed": return new ConflictError(BATCH_MESSAGE.GROUPS_CHANGED);
    default: return new ConflictError(BATCH_MESSAGE.CANNOT_SORT);
  }
}

/** The platform's top-level categories, as the model's hint to what the shop sells (D3). Ids are never read back. */
async function categoryHints(): Promise<WritingRequest["input"]["categories"]> {
  return (await categoryService.getCategories()).filter((c) => c.parentId === null).map((c) => ({ id: c.id, path: c.name }));
}

// The parser moves every unplaced number to Not sure, so an answer with no group at all is the unusable one.
const unusable = (reply: BulkGroupReply) => reply.groups.length === 0;

async function attemptAt(request: WritingRequest, tier: WritingTier): Promise<BulkGroupReply> {
  const prepared: PreparedWriting = await writingPort.prepare({ ...request, tier });
  const reserved = await prisma.$transaction((tx) => spendGuard.reserve(tx, prepared));
  return (await writingPort.runBulkGroup(prepared, reserved, new AbortController().signal)).reply;
}

/**
 * The call: Flex first; a Flex call that was unavailable (429, 503) or not answered in three minutes is tried once more at
 * the standard tier under its own key, so a batch finishes in minutes (Q4). A refusal or an unusable reply is not routed
 * around. Anything that cannot give groups returns why, and the batch takes the one-group path (R11).
 */
async function sortCall(orgId: string, batchId: string, attempt: number, assetIds: readonly string[]): Promise<{ groups: GroupWrite[]; failedReason: string | null }> {
  const request: WritingRequest = {
    purpose: WRITING_PURPOSE.BULK_GROUP, orgId, subjectKey: `batch:${batchId}`, attempt,
    input: { notes: "", categories: await categoryHints() }, imageAssetIds: [...assetIds],
  };
  const failed = (failedReason: string) => ({ groups: oneGroup(assetIds), failedReason });
  let reply: BulkGroupReply;
  try {
    try {
      reply = await attemptAt(request, WRITING_TIER.FLEX);
    } catch (error) {
      // Flex is preview and best effort: anything but a safety refusal goes to the standard tier once, including a redelivery
      // that finds its Flex row already failed.
      if (!(error instanceof WritingFailure) || error.kind === WRITING_FAILURE.REFUSED) throw error;
      reply = await attemptAt(request, WRITING_TIER.STANDARD);
    }
  } catch (error) {
    if (error instanceof SpendRefused) return failed(pausedBecause(error.reason));
    if (error instanceof WritingFailure) return failed(SORT_FAILURE.SERVICE);
    throw error;
  }
  if (unusable(reply)) return failed(SORT_FAILURE.UNUSABLE);
  return { groups: groupsFromReply(reply, assetIds), failedReason: null };
}

const dto = (state: BatchState, version: number): BatchVersionDTO => ({ state, version });

export const sortService = {
  /** `POST [id]/sort`: queue the sort (the route holds AI listing). Answers where the batch is now. */
  async request(orgId: string, batchId: string, activeSeconds?: number): Promise<BatchVersionDTO> {
    const result = await batchRepository.requestSort(orgId, batchId, new Date(), activeSeconds);
    if (result.kind !== "ok") throw refusal(result.kind === "notOpen" ? "cannotSort" : result.kind);
    return dto(result.state, result.version);
  },

  /** `POST [id]/sort-myself` (D12): free, and works with the feature off. Every photo in one group. */
  async sortMyself(orgId: string, batchId: string, activeSeconds?: number): Promise<BatchVersionDTO> {
    const result = await batchRepository.sortMyself(orgId, batchId, activeSeconds);
    if (result.kind !== "ok") throw refusal(result.kind === "notOpen" ? "cannotSort" : result.kind);
    return dto(result.state, result.version);
  },

  /** `PUT [id]/groups` (D4): the whole list, against the version the device read. */
  async replaceGroups(orgId: string, batchId: string, version: number, groups: readonly GroupWrite[], activeSeconds?: number): Promise<BatchVersionDTO & { groups: BatchGroupDTO[] }> {
    const tidy = groups.map((g) => tidyGroup(g.notSure ? { ...g, familyKey: null, colours: {} } : g));
    const result = await batchRepository.replaceGroups(orgId, batchId, version, tidy, checkGroups, activeSeconds);
    if (result.kind === "refused") throw new DomainError(result.message, { field: "groups" });
    if (result.kind !== "ok") throw refusal(result.kind === "notOpen" ? "cannotSort" : result.kind);
    return { ...dto(result.state, result.version), groups: result.groups.map((g: GroupRow) => toGroupDTO(g)) };
  },

  /**
   * The `listing.bulk-sort` job (D3). Claim, call, write; each a step of its own. With AI listing switched off after the job
   * was queued it ends as "Sort them myself" (D12). On the queue's last attempt an unexpected failure still ends the batch in
   * one group, so none stays `SORTING` for ever (H6).
   */
  async run(orgId: string, batchId: string, finalAttempt = false): Promise<void> {
    const claim = await batchRepository.claimSort(orgId, batchId, new Date());
    if (!claim) return;
    try {
      if (claim.assetIds.length === 0) {
        await batchRepository.writeSort(orgId, batchId, [], SORT_FAILURE.UNUSABLE);
        return;
      }
      if (!(await featureAccessService.can(orgId, FEATURE.AI_LISTING))) {
        await batchRepository.writeSort(orgId, batchId, oneGroup(claim.assetIds), SORT_FAILURE.FEATURE_OFF);
        return;
      }
      const { groups, failedReason } = await sortCall(orgId, batchId, claim.attempt, claim.assetIds);
      await batchRepository.writeSort(orgId, batchId, groups, failedReason);
    } catch (error) {
      if (!finalAttempt) throw error;
      console.error(`[listing] sort of batch ${batchId} ended in one group: ${error instanceof Error ? error.name : "error"}`);
      await batchRepository.writeSort(orgId, batchId, oneGroup(claim.assetIds), SORT_FAILURE.EXHAUSTED);
    }
  },
};
