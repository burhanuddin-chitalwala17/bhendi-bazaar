import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { uniqueViolationFields } from "@server/shared/constraint";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { bulkSortSpec } from "@server/shared/jobs/bulk-sort.job";
import { bulkMakeSpec } from "@server/shared/jobs/bulk-make.job";
import { bulkSuggestSpec } from "@server/shared/jobs/bulk-suggest.job";
import {
  BATCH_GROUP_MAX, BATCH_PHOTO_MAX, BATCH_STATE, GROUP_SUGGESTION, PHOTO_STATE, SORT_ATTEMPTS_MAX, SORT_FAILURE, canMove,
  type BatchPhotoInput, type BatchState, type GroupSuggestionState, type GroupWrite, type PhotoState,
} from "./batch.types";
import { planProducts } from "./make";
import { OPEN } from "./batch.read.repository";
import type {
  CloseResult, GroupRow, GroupsResult, MadeDraft, MakeRequestResult, RegisterResult, ReportResult, RetryClaim, SortClaim, SortMyselfResult, SortRequestResult,
} from "./batch.results";

export type { GroupRow } from "./batch.results";

/**
 * The one way to reach `ListingBatch` and its three children (Invariant 5; bulk-photo-drop D1). Every write to the batch
 * or a child bumps `version`, so a device's "has it changed?" is one statement (D6). A command that must see the batch
 * as it is locks its row first (`FOR UPDATE`), so two devices cannot both pass a check and both write.
 */

/** Longer than a Flex call is waited for (3 minutes) and its standard fallback (1 minute) together. */
const STALE_WRITING_MS = 5 * 60_000;

export interface Locked {
  id: string;
  state: BatchState;
  closedAt: Date | null;
  version: number;
  sortAttempts: number;
  sortFailedReason: string | null;
  closeRequestedAt: Date | null;
}

export async function lock(tx: Prisma.TransactionClient, orgId: string, id: string): Promise<Locked | null> {
  const rows = await tx.$queryRaw<Locked[]>`SELECT "id", "state"::text AS "state", "closedAt", "version", "sortAttempts", "sortFailedReason", "closeRequestedAt" FROM "ListingBatch" WHERE "id" = ${id} AND "orgId" = ${orgId} FOR UPDATE`;
  return rows[0] ?? null;
}

export const isOpen = (batch: Locked) => batch.closedAt === null && batch.state !== BATCH_STATE.FINISHED;

export const bump = (activeSeconds?: number) => ({ version: { increment: 1 }, activeSeconds: { increment: activeSeconds ?? 0 } });

/** The batch's uploaded photos in the order they were picked, one asset once even when two files were the same picture (D2). */
async function uploadedAssetIds(tx: Prisma.TransactionClient, batchId: string): Promise<{ assetIds: string[]; waiting: boolean }> {
  const photos = await tx.listingBatchPhoto.findMany({ where: { batchId }, orderBy: { position: "asc" }, select: { state: true, assetId: true } });
  const assetIds = [...new Set(photos.flatMap((p) => (p.state === PHOTO_STATE.UPLOADED && p.assetId ? [p.assetId] : [])))];
  return { assetIds, waiting: photos.some((p) => p.state === PHOTO_STATE.WAITING) };
}

/** Groups are replaced as a list: the order given is the order shown. Only unmade groups are ever replaced (D4, D5). */
async function replaceGroupRows(tx: Prisma.TransactionClient, batchId: string, groups: readonly GroupWrite[]): Promise<void> {
  await tx.listingBatchGroup.deleteMany({ where: { batchId } });
  await tx.listingBatchGroup.createMany({
    data: groups.map((g, position) => ({
      batchId, position, label: g.label, notSure: g.notSure, familyKey: g.familyKey, colours: g.colours,
      photoAssetIds: g.photoAssetIds, suggestion: GROUP_SUGGESTION.WAITING,
    })),
  });
}

export const batchRepository = {
  /**
   * Opens a batch for the shop. The partial unique index decides a race: the loser's insert fails and it returns the
   * batch that won, so two creates at once make one batch (A11).
   */
  async create(orgId: string): Promise<{ batch: { id: string; state: BatchState; version: number; startedAt: Date }; created: boolean }> {
    const select = { id: true, state: true, version: true, startedAt: true } as const;
    try {
      return { batch: await prisma.listingBatch.create({ data: { orgId }, select }), created: true };
    } catch (error) {
      if (uniqueViolationFields(error) === null) throw error;
      const open = await prisma.listingBatch.findFirst({ where: { orgId, ...OPEN }, select });
      if (!open) throw error;
      return { batch: open, created: false };
    }
  },

  /** A write the batch did not make itself (an answer, a price, a sale): its version moves, so a device's check sees it, and the device's seconds are added (D6, D11). */
  async touch(orgId: string, id: string, activeSeconds?: number): Promise<number | null> {
    const moved = await prisma.listingBatch.updateMany({ where: { id, orgId }, data: bump(activeSeconds) });
    if (moved.count === 0) return null;
    return (await prisma.listingBatch.findUniqueOrThrow({ where: { id }, select: { version: true } })).version;
  },

  /** Moves a batch along the state machine, only from the state the caller read; false when it had already moved. */
  async move(orgId: string, id: string, from: BatchState, to: BatchState): Promise<boolean> {
    if (!canMove(from, to)) throw new Error(`A batch does not move from ${from} to ${to}`);
    const result = await prisma.listingBatch.updateMany({
      where: { id, orgId, state: from, closedAt: null },
      data: { state: to, version: { increment: 1 } },
    });
    return result.count === 1;
  },

  /** Registers the picked files before any bytes move, so an upload resumes. Known keys are kept, which makes a resume safe. */
  async registerPhotos(orgId: string, id: string, photos: readonly BatchPhotoInput[], activeSeconds?: number): Promise<RegisterResult> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch) return { kind: "notFound" };
      if (!isOpen(batch) || batch.state !== BATCH_STATE.UPLOADING) return { kind: "notOpen" };
      const known = await tx.listingBatchPhoto.findMany({ where: { batchId: id }, select: { clientKey: true } });
      const have = new Set(known.map((p) => p.clientKey));
      const fresh = [...new Map(photos.map((p) => [p.clientKey, p])).values()].filter((p) => !have.has(p.clientKey));
      const total = known.length + fresh.length;
      if (total > BATCH_PHOTO_MAX) return { kind: "tooMany" };
      await tx.listingBatchPhoto.createMany({
        data: fresh.map((p, i) => ({ batchId: id, clientKey: p.clientKey, contentHash: p.contentHash ?? null, position: known.length + i })),
      });
      await tx.listingBatch.update({ where: { id }, data: { photosPicked: total, ...bump(activeSeconds) } });
      return { kind: "ok", total };
    });
  },

  /** One photo's outcome: uploaded with its asset, failed, or back to waiting for a retry. */
  async reportPhoto(orgId: string, id: string, clientKey: string, state: PhotoState, assetId: string | null, activeSeconds?: number): Promise<ReportResult> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch) return { kind: "notFound" };
      if (!isOpen(batch) || batch.state !== BATCH_STATE.UPLOADING) return { kind: "notOpen" };
      const moved = await tx.listingBatchPhoto.updateMany({
        where: { batchId: id, clientKey },
        data: { state, assetId: state === PHOTO_STATE.UPLOADED ? assetId : null },
      });
      if (moved.count === 0) return { kind: "noPhoto" };
      await tx.listingBatch.update({ where: { id }, data: bump(activeSeconds) });
      return { kind: "ok" };
    });
  },

  /**
   * D10: a batch that is not being made closes now; one being made records the request and the make job closes it once
   * every group is made. A batch already closed or finished answers success and changes nothing.
   */
  async close(orgId: string, id: string, now: Date, activeSeconds?: number): Promise<CloseResult> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch) return { kind: "notFound" };
      if (!isOpen(batch)) return { kind: "closed", state: batch.state, changed: false };
      if (batch.state === BATCH_STATE.MAKING) {
        await tx.listingBatch.update({ where: { id }, data: { closeRequestedAt: now, ...bump(activeSeconds) } });
        return { kind: "requested" };
      }
      if (!canMove(batch.state, BATCH_STATE.CLOSED)) return { kind: "closed", state: batch.state, changed: false };
      await tx.listingBatch.update({ where: { id }, data: { state: BATCH_STATE.CLOSED, closedAt: now, ...bump(activeSeconds) } });
      return { kind: "closed", state: BATCH_STATE.CLOSED, changed: true };
    });
  },

  /**
   * D3: moves a batch to `SORTING` and queues the sort in the same transaction, so a queued job always has its batch and a
   * batch never waits on a job that was not queued. From `UPLOADING` once every file has settled; from `GROUPED` for the
   * one "Try sorting again", only after a failed sort. A second tap on a batch already sorting answers success.
   */
  async requestSort(orgId: string, id: string, now: Date, activeSeconds?: number): Promise<SortRequestResult> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch) return { kind: "notFound" };
      if (!isOpen(batch)) return { kind: "notOpen" };
      if (batch.state === BATCH_STATE.SORTING) return { kind: "ok", state: batch.state, version: batch.version };
      if (batch.state === BATCH_STATE.UPLOADING) {
        const settled = await uploadedAssetIds(tx, id);
        if (settled.waiting) return { kind: "stillUploading" };
        if (settled.assetIds.length === 0) return { kind: "noPhotos" };
      } else if (batch.state === BATCH_STATE.GROUPED) {
        const retryable = batch.sortFailedReason !== null && batch.sortFailedReason !== SORT_FAILURE.FEATURE_OFF;
        if (!retryable || (await tx.listingBatchGroup.count({ where: { batchId: id, productId: { not: null } } })) > 0) return { kind: "cannotSort" };
        if (batch.sortAttempts >= SORT_ATTEMPTS_MAX) return { kind: "noMoreTries" };
      } else {
        return { kind: "cannotSort" };
      }
      const moved = await tx.listingBatch.update({
        where: { id },
        data: { state: BATCH_STATE.SORTING, sortRequestedAt: now, sortStartedAt: null, sortFailedReason: null, sortAttempts: { increment: 1 }, ...bump(activeSeconds) },
        select: { version: true },
      });
      await enqueue(tx, bulkSortSpec, { orgId, batchId: id });
      return { kind: "ok", state: BATCH_STATE.SORTING, version: moved.version };
    });
  },

  /**
   * The sort job's claim: a short transaction that ends as a no-op unless the batch is still `SORTING` and open, so a job
   * that arrives after "Sort them myself", a close or a redelivery does nothing (D3). Never held across the call.
   */
  async claimSort(orgId: string, id: string, now: Date): Promise<SortClaim | null> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch || !isOpen(batch) || batch.state !== BATCH_STATE.SORTING) return null;
      await tx.listingBatch.update({ where: { id }, data: { sortStartedAt: now, ...bump() } });
      return { attempt: batch.sortAttempts, assetIds: (await uploadedAssetIds(tx, id)).assetIds };
    });
  },

  /**
   * The sort job's write, in a transaction of its own: the groups replace any there and the batch becomes `GROUPED`, only if
   * it is still `SORTING` and open. `failedReason` is set when the groups are the one-group fallback (R11).
   */
  async writeSort(orgId: string, id: string, groups: readonly GroupWrite[], failedReason: string | null): Promise<boolean> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch || !isOpen(batch) || batch.state !== BATCH_STATE.SORTING) return false;
      await replaceGroupRows(tx, id, groups);
      await tx.listingBatch.update({ where: { id }, data: { state: BATCH_STATE.GROUPED, sortFailedReason: failedReason, ...bump() } });
      return true;
    });
  },

  /**
   * D3, Q13: the shop sorts it by hand. Every uploaded photo goes into one group, from `UPLOADING` (the feature is off) or
   * `SORTING` (the worker is down). A batch already `GROUPED` is left as it is. Free, so it never asks the feature.
   */
  async sortMyself(orgId: string, id: string, activeSeconds?: number): Promise<SortMyselfResult> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch) return { kind: "notFound" };
      if (!isOpen(batch)) return { kind: "notOpen" };
      if (batch.state === BATCH_STATE.GROUPED) return { kind: "ok", state: batch.state, version: batch.version };
      if (batch.state !== BATCH_STATE.UPLOADING && batch.state !== BATCH_STATE.SORTING) return { kind: "cannotSort" };
      const photos = await uploadedAssetIds(tx, id);
      if (batch.state === BATCH_STATE.UPLOADING && photos.waiting) return { kind: "stillUploading" };
      if (photos.assetIds.length === 0) return { kind: "noPhotos" };
      await replaceGroupRows(tx, id, [{ label: "All photos", notSure: false, familyKey: null, colours: {}, photoAssetIds: photos.assetIds }]);
      const moved = await tx.listingBatch.update({ where: { id }, data: { state: BATCH_STATE.GROUPED, ...bump(activeSeconds) }, select: { version: true } });
      return { kind: "ok", state: BATCH_STATE.GROUPED, version: moved.version };
    });
  },

  /**
   * D4: the shop's whole group list replaces the stored one, only while `GROUPED`, only against the version the device
   * read, and only for photos this batch holds. `check` is the caller's rule on the list (counts, duplicates).
   */
  async replaceGroups(
    orgId: string, id: string, version: number, groups: readonly GroupWrite[],
    check: (groups: readonly GroupWrite[], assetIds: ReadonlySet<string>) => string | null, activeSeconds?: number,
  ): Promise<GroupsResult> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch) return { kind: "notFound" };
      if (!isOpen(batch)) return { kind: "notOpen" };
      if (batch.state === BATCH_STATE.MAKING || batch.state === BATCH_STATE.QUEUE) return { kind: "made" };
      if (batch.state !== BATCH_STATE.GROUPED) return { kind: "notGrouped" };
      if (batch.version !== version) return { kind: "changed" };
      if ((await tx.listingBatchGroup.count({ where: { batchId: id, productId: { not: null } } })) > 0) return { kind: "made" };
      const refusal = check(groups, new Set((await uploadedAssetIds(tx, id)).assetIds));
      if (refusal) return { kind: "refused", message: refusal };
      await replaceGroupRows(tx, id, groups);
      // Edited by hand: "Try sorting again" would overwrite the edits, so the failure is no longer one to retry.
      const moved = await tx.listingBatch.update({ where: { id }, data: { sortFailedReason: null, ...bump(activeSeconds) }, select: { version: true } });
      const rows = await tx.listingBatchGroup.findMany({ where: { batchId: id }, orderBy: { position: "asc" } });
      return { kind: "ok", state: batch.state, version: moved.version, groups: rows };
    });
  },

  /**
   * D5: moves a checked batch to `MAKING` and queues the make in the same transaction. The groups become the products
   * to make, once, here: Not sure photos stay in the library, and each colour of a family is a group of its own, all
   * naming one family. A second tap on a batch already being made answers success; "Try again" after a failed make runs
   * this again and changes nothing already shaped (members keep their shared key).
   */
  async requestMake(orgId: string, id: string, activeSeconds?: number): Promise<MakeRequestResult> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch) return { kind: "notFound" };
      if (!isOpen(batch)) return { kind: "notOpen" };
      if (batch.state === BATCH_STATE.MAKING) return { kind: "ok", state: batch.state, version: batch.version };
      if (batch.state !== BATCH_STATE.GROUPED) return { kind: "notGrouped" };
      const rows = await tx.listingBatchGroup.findMany({ where: { batchId: id }, orderBy: { position: "asc" } });
      const made = rows.filter((g) => g.productId !== null);
      const planned = planProducts(rows.filter((g) => g.productId === null).map((g) => ({ id: g.id, label: g.label, notSure: g.notSure, familyKey: g.familyKey, colours: (g.colours ?? {}) as Record<string, string>, photoAssetIds: g.photoAssetIds })), made.map((g) => g.familyKey));
      if (planned.length === 0 && made.length === 0) return { kind: "nothingToMake" };
      if (planned.length + made.length > BATCH_GROUP_MAX) return { kind: "tooMany" };
      await tx.listingBatchGroup.deleteMany({ where: { batchId: id, productId: null } });
      const first = made.reduce((top, g) => Math.max(top, g.position + 1), 0);
      await tx.listingBatchGroup.createMany({
        data: planned.map((g, i) => ({ batchId: id, position: first + i, label: g.label, notSure: false, familyKey: g.familyKey, colours: g.colours, photoAssetIds: g.photoAssetIds, suggestion: GROUP_SUGGESTION.WAITING })),
      });
      const moved = await tx.listingBatch.update({ where: { id }, data: { state: BATCH_STATE.MAKING, ...bump(activeSeconds) }, select: { version: true } });
      await enqueue(tx, bulkMakeSpec, { orgId, batchId: id });
      return { kind: "ok", state: BATCH_STATE.MAKING, version: moved.version };
    });
  },

  /**
   * One group's draft, in a transaction of its own that carries the batch's lock: the draft (and its family) is made by
   * `make` in the same transaction that records its product id and queues its suggestion, so a redelivered job finds the
   * group made and skips it (D5, H2). A colour's family is the one its siblings already made.
   */
  async makeGroup(
    orgId: string, id: string, groupId: string, now: Date,
    make: (tx: Prisma.TransactionClient, group: GroupRow, familyId: string | null) => Promise<MadeDraft>,
  ): Promise<string | null> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch || !isOpen(batch) || batch.state !== BATCH_STATE.MAKING) return null;
      const group = await tx.listingBatchGroup.findFirst({ where: { id: groupId, batchId: id, productId: null } });
      if (!group) return null;
      const sibling = group.familyKey ? await tx.listingBatchGroup.findFirst({ where: { batchId: id, familyKey: group.familyKey, familyId: { not: null } }, select: { familyId: true } }) : null;
      const made = await make(tx, group, sibling?.familyId ?? null);
      await tx.listingBatchGroup.update({
        where: { id: groupId },
        data: { productId: made.productId, familyId: made.familyId, suggestion: GROUP_SUGGESTION.WAITING, suggestAttempts: 1, suggestionQueuedAt: now },
      });
      await tx.listingBatch.update({ where: { id }, data: bump() });
      await enqueue(tx, bulkSuggestSpec, { orgId, batchId: id, groupId });
      return made.productId;
    });
  },

  /**
   * The make job's end: every group made means `QUEUE`, and a close asked for meanwhile closes it (D10); a job that gives up
   * (`failed`) returns the batch to `GROUPED` for "Try again", and still honours a close. Only while `MAKING` and open.
   */
  async endMake(orgId: string, id: string, now: Date, failed: boolean): Promise<BatchState | null> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch || !isOpen(batch) || batch.state !== BATCH_STATE.MAKING) return null;
      const left = await tx.listingBatchGroup.count({ where: { batchId: id, productId: null } });
      if (left > 0 && !failed) throw new Error(`Batch ${id} still has ${left} groups to make`);
      const to = left > 0 ? BATCH_STATE.GROUPED : BATCH_STATE.QUEUE;
      const closes = batch.closeRequestedAt !== null;
      // The machine refuses MAKING to CLOSED, so a close request goes by way of the state the make ended in.
      if (!canMove(BATCH_STATE.MAKING, to) || (closes && !canMove(to, BATCH_STATE.CLOSED))) throw new Error(`A batch does not move from MAKING to ${to}`);
      const final = closes ? BATCH_STATE.CLOSED : to;
      await tx.listingBatch.update({ where: { id }, data: { state: final, ...(closes ? { closedAt: now } : {}), ...bump() } });
      return final;
    });
  },

  /** The suggestion job's claim: the group's draft and ask number, only while the suggestion has not settled. */
  async claimSuggest(orgId: string, id: string, groupId: string, now: Date): Promise<{ productId: string; attempt: number } | null> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch) return null;
      const group = await tx.listingBatchGroup.findFirst({ where: { id: groupId, batchId: id, productId: { not: null }, suggestion: { in: [GROUP_SUGGESTION.WAITING, GROUP_SUGGESTION.WRITING] } } });
      if (!group?.productId) return null;
      // A row a retry took is being written by that request, not by a late delivery of the job.
      if (group.suggestion === GROUP_SUGGESTION.WRITING && !(group.suggestionStartedAt && now.getTime() - group.suggestionStartedAt.getTime() > STALE_WRITING_MS) && group.suggestAttempts > 1) return null;
      await tx.listingBatchGroup.update({ where: { id: groupId }, data: { suggestion: GROUP_SUGGESTION.WRITING, suggestionStartedAt: now } });
      await tx.listingBatch.update({ where: { id }, data: bump() });
      return { productId: group.productId, attempt: group.suggestAttempts };
    });
  },

  /** How a suggestion ended, written only while it was still being written (a settled row is never overwritten). */
  async settleSuggest(orgId: string, id: string, groupId: string, suggestion: GroupSuggestionState, reason: string | null): Promise<boolean> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch) return false;
      const moved = await tx.listingBatchGroup.updateMany({
        where: { id: groupId, batchId: id, suggestion: { in: [GROUP_SUGGESTION.WAITING, GROUP_SUGGESTION.WRITING] } },
        data: { suggestion, suggestionReason: reason },
      });
      if (moved.count === 0) return false;
      await tx.listingBatch.update({ where: { id }, data: bump() });
      return true;
    });
  },

  /** "Try again" on a row (D5): only a suggestion that failed or was never made, with a fresh ask number. */
  async requestSuggestRetry(orgId: string, id: string, groupId: string, now: Date): Promise<RetryClaim> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch) return { kind: "notFound" };
      const group = await tx.listingBatchGroup.findFirst({ where: { id: groupId, batchId: id, productId: { not: null } } });
      if (!group?.productId) return { kind: "notFound" };
      // A "Writing" row older than the longest call is one whose request died: it may be asked for again (H6).
      const stale = group.suggestion === GROUP_SUGGESTION.WRITING && group.suggestionStartedAt !== null && now.getTime() - group.suggestionStartedAt.getTime() > STALE_WRITING_MS;
      if (group.suggestion !== GROUP_SUGGESTION.FAILED && group.suggestion !== GROUP_SUGGESTION.NONE && !stale) return { kind: "cannotRetry" };
      await tx.listingBatchGroup.update({
        where: { id: groupId },
        data: { suggestion: GROUP_SUGGESTION.WRITING, suggestionReason: null, suggestionStartedAt: now, suggestAttempts: { increment: 1 } },
      });
      await tx.listingBatch.update({ where: { id }, data: bump() });
      return { kind: "ok", productId: group.productId, attempt: group.suggestAttempts + 1 };
    });
  },
};
