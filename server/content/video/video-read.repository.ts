import { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { writingRepository } from "@server/content/writing.repository";
import { VIDEO_FAILURE, VIDEO_READ_STATE, type VideoFailure, type VideoFrame, type VideoReadState, type VideoSeen } from "@server/content/video/video.types";
import type { HeardNumber } from "@server/content/voice/voice.types";

/**
 * The one reader and writer of `VideoRead` (Invariant 5; video-input D1). Every query is scoped by `{ id, orgId, productId }`: a
 * read of another shop or product reads as not found. A move is a compare-and-set on the state it leaves.
 */
export interface VideoReadRow {
  id: string;
  orgId: string;
  userId: string;
  productId: string;
  askId: string;
  showToBuyers: boolean;
  mime: string;
  durationMs: number;
  bytes: number;
  uploadId: string | null;
  state: VideoReadState;
  failure: VideoFailure | null;
  attempt: number;
  writingId: string | null;
  text: string | null;
  numbers: HeardNumber[];
  partial: boolean;
  contactHeard: boolean;
  frames: VideoFrame[];
  seen: VideoSeen | null;
  /** The photos the read saw, and a hash of the words as read: what `use` compares to know nothing changed (Q13). */
  photoIds: string[];
  wordsHash: string | null;
  shownAssetId: string | null;
  usedAt: Date | null;
  createdAt: Date;
  expiresAt: Date | null;
}

const SELECT = {
  id: true, orgId: true, userId: true, productId: true, askId: true, showToBuyers: true, mime: true, durationMs: true, bytes: true,
  uploadId: true, state: true, failure: true, attempt: true, writingId: true, text: true, numbers: true, partial: true,
  contactHeard: true, frames: true, seen: true, photoIds: true, wordsHash: true, shownAssetId: true, usedAt: true, createdAt: true, expiresAt: true,
} as const;

type Selected = Prisma.VideoReadGetPayload<{ select: typeof SELECT }>;

const toRow = (row: Selected): VideoReadRow => ({
  ...row,
  numbers: (row.numbers as HeardNumber[] | null) ?? [],
  frames: (row.frames as VideoFrame[] | null) ?? [],
});

/** What a finished read keeps (D4.7); the frames' images are in the private store, only their numbers and captions here. */
export interface VideoFound {
  text: string | null;
  numbers: HeardNumber[];
  partial: boolean;
  contactHeard: boolean;
  frames: VideoFrame[];
  seen: VideoSeen;
  /** `TOO_DARK`, `NOTHING_SHOWN` or `NOTHING_HEARD` when nothing came of it (A8); `DONE` all the same. */
  failure: VideoFailure | null;
  photoIds: string[];
  wordsHash: string | null;
  expiresAt: Date;
}

export interface Scope {
  id: string;
  orgId: string;
  productId: string;
}

export interface NewVideoRead {
  id: string;
  orgId: string;
  userId: string;
  productId: string;
  askId: string;
  showToBuyers: boolean;
  mime: string;
  durationMs: number;
  bytes: number;
  writingId: string;
}

type Tx = Prisma.TransactionClient;

/** A purge pass handles this many of each kind; the next day's run takes the rest. */
const PURGE_BATCH = 200;
/** A use in flight owns its frames and words this long; the purge leaves them until it is surely over. */
const SPENT_GRACE_MS = 60 * 60_000;

export const videoReadRepository = {
  async create(read: NewVideoRead, tx: Tx): Promise<VideoReadRow> {
    return toRow(await tx.videoRead.create({ data: read, select: SELECT }));
  },

  async find(scope: Scope, tx: Tx | typeof prisma = prisma): Promise<VideoReadRow | null> {
    const row = await tx.videoRead.findFirst({ where: scope, select: SELECT });
    return row ? toRow(row) : null;
  },

  /** A seen ask id of this shop's product, so a second tap returns the same read (D3). */
  async byAskId(orgId: string, productId: string, askId: string, tx: Tx | typeof prisma = prisma): Promise<VideoReadRow | null> {
    const row = await tx.videoRead.findFirst({ where: { orgId, productId, askId }, select: SELECT });
    return row ? toRow(row) : null;
  },

  /** The product's newest read, whatever became of it (D5). */
  async latest(orgId: string, productId: string): Promise<VideoReadRow | null> {
    const row = await prisma.videoRead.findFirst({ where: { orgId, productId }, orderBy: { createdAt: "desc" }, select: SELECT });
    return row ? toRow(row) : null;
  },

  /**
   * Reads of the product that may still answer: waiting for an upload (one still inside its day, past which the purge releases it),
   * queued or being read. Create is refused while there is one (D1, H9).
   */
  async inProgress(productId: string, waitingSince: Date, tx: Tx): Promise<number> {
    return await tx.videoRead.count({
      where: {
        productId,
        OR: [{ state: { in: [VIDEO_READ_STATE.QUEUED, VIDEO_READ_STATE.READING] } }, { state: VIDEO_READ_STATE.WAITING_UPLOAD, createdAt: { gt: waitingSince } }],
      },
    });
  },

  /**
   * The multipart upload's id, kept only while the read is waiting for it: a compare-and-set on the id the caller saw (null for
   * the first start), so of two calls starting an upload together one id stands and the other is aborted by its maker.
   */
  async swapUploadId(scope: Scope, from: string | null, to: string): Promise<boolean> {
    const { count } = await prisma.videoRead.updateMany({ where: { ...scope, state: VIDEO_READ_STATE.WAITING_UPLOAD, uploadId: from }, data: { uploadId: to } });
    return count === 1;
  },

  /** `WAITING_UPLOAD` to `QUEUED`, its upload finished; false when it already moved (a second `uploaded`, or Cancel won). */
  async queue(scope: Scope, tx: Tx): Promise<boolean> {
    const { count } = await tx.videoRead.updateMany({ where: { ...scope, state: VIDEO_READ_STATE.WAITING_UPLOAD }, data: { state: VIDEO_READ_STATE.QUEUED, uploadId: null } });
    return count === 1;
  },

  /** `WAITING_UPLOAD` to `FAILED_FINAL` with its reason; false when it already moved. */
  async failFinal(scope: Scope, failure: VideoFailure, tx: Tx): Promise<boolean> {
    const { count } = await tx.videoRead.updateMany({ where: { ...scope, state: VIDEO_READ_STATE.WAITING_UPLOAD }, data: { state: VIDEO_READ_STATE.FAILED_FINAL, failure, uploadId: null } });
    return count === 1;
  },

  /** Cancel: the read is removed only while it is still waiting for its upload, so a racing `uploaded` wins (D3). */
  async removeWaiting(scope: Scope, tx: Tx): Promise<boolean> {
    const { count } = await tx.videoRead.deleteMany({ where: { ...scope, state: VIDEO_READ_STATE.WAITING_UPLOAD } });
    return count === 1;
  },

  // ---- The job (D4) ----

  /**
   * `QUEUED` to `READING`, or a `READING` read whose lease has run out (a worker died after its claim), stamped with the claim's
   * instant, the token every later write is fenced by. Failing that, a `DONE` read still owed its shown copy (D7, H8) is claimed
   * for that alone. Null when another worker holds it or the read is past both.
   */
  async claim(scope: Scope, now: Date, leaseMs: number): Promise<{ at: Date; shownOnly: boolean } | null> {
    const stale = new Date(now.getTime() - leaseMs);
    const reading = await prisma.videoRead.updateMany({
      where: { ...scope, OR: [{ state: VIDEO_READ_STATE.QUEUED }, { state: VIDEO_READ_STATE.READING, claimedAt: { lt: stale } }] },
      data: { state: VIDEO_READ_STATE.READING, claimedAt: now },
    });
    if (reading.count === 1) return { at: now, shownOnly: false };
    const shown = await prisma.videoRead.updateMany({
      where: { ...scope, state: VIDEO_READ_STATE.DONE, showToBuyers: true, shownAssetId: null, OR: [{ claimedAt: null }, { claimedAt: { lt: stale } }] },
      data: { claimedAt: now },
    });
    return shown.count === 1 ? { at: now, shownOnly: true } : null;
  },

  /** `READING` to `DONE` with what was found, by the claim that holds the lease; `keepLease` holds it on for the shown copy that follows (D7). */
  async finish(scope: Scope, claim: Date, found: VideoFound, keepLease: boolean): Promise<boolean> {
    const { count } = await prisma.videoRead.updateMany({
      where: { ...scope, state: VIDEO_READ_STATE.READING, claimedAt: claim },
      data: {
        state: VIDEO_READ_STATE.DONE,
        claimedAt: keepLease ? claim : null,
        failure: found.failure,
        text: found.text,
        numbers: found.numbers.length > 0 ? (found.numbers as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
        partial: found.partial,
        contactHeard: found.contactHeard,
        frames: found.frames.length > 0 ? (found.frames as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
        seen: found.seen,
        photoIds: found.photoIds,
        wordsHash: found.wordsHash,
        expiresAt: found.expiresAt,
      },
    });
    return count === 1;
  },

  /** `READING` to a failure by the claim, with the reservation released in the same transaction so a read never ends still holding money. */
  async end(scope: Scope, claim: Date, state: typeof VIDEO_READ_STATE.FAILED_PASSING | typeof VIDEO_READ_STATE.FAILED_FINAL, failure: VideoFailure, release: (writingId: string, tx: Tx) => Promise<unknown>): Promise<boolean> {
    return await prisma.$transaction(async (tx) => {
      const { count } = await tx.videoRead.updateMany({ where: { ...scope, state: VIDEO_READ_STATE.READING, claimedAt: claim }, data: { state, failure, claimedAt: null } });
      if (count !== 1) return false;
      const row = await tx.videoRead.findFirstOrThrow({ where: scope, select: { writingId: true } });
      if (row.writingId) await release(row.writingId, tx);
      return true;
    });
  },

  /** The product is gone: the read is deleted with its reservation released, by the claim that holds it. */
  async dropClaimed(scope: Scope, claim: Date, release: (writingId: string, tx: Tx) => Promise<unknown>): Promise<boolean> {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.videoRead.findFirst({ where: { ...scope, state: VIDEO_READ_STATE.READING, claimedAt: claim }, select: { writingId: true } });
      if (!row) return false;
      const { count } = await tx.videoRead.deleteMany({ where: { ...scope, state: VIDEO_READ_STATE.READING, claimedAt: claim } });
      if (count === 1 && row.writingId) await release(row.writingId, tx);
      return count === 1;
    });
  },

  /** The ledger row the read now settles, when the standard tier is tried after Flex failed (D4.4); only by the claim that holds the lease. */
  async setWriting(scope: Scope, claim: Date, writingId: string, tx: Tx = prisma): Promise<boolean> {
    const { count } = await tx.videoRead.updateMany({ where: { ...scope, state: VIDEO_READ_STATE.READING, claimedAt: claim }, data: { writingId } });
    return count === 1;
  },

  /** `READING` back to `QUEUED` by the claim, so a retried delivery takes it at once instead of waiting out the lease. */
  async requeue(scope: Scope, claim: Date): Promise<boolean> {
    const { count } = await prisma.videoRead.updateMany({ where: { ...scope, state: VIDEO_READ_STATE.READING, claimedAt: claim }, data: { state: VIDEO_READ_STATE.QUEUED, claimedAt: null } });
    return count === 1;
  },

  /** The lease on a `DONE` read let go, so a retried delivery can claim its shown copy at once. */
  async unclaim(scope: Scope, claim: Date): Promise<boolean> {
    const { count } = await prisma.videoRead.updateMany({ where: { ...scope, state: VIDEO_READ_STATE.DONE, claimedAt: claim }, data: { claimedAt: null } });
    return count === 1;
  },

  /** The shown copy's asset, once: a compare-and-set on `shownAssetId IS NULL`, so a retry never imports twice (D7). */
  async setShown(scope: Scope, claim: Date, assetId: string): Promise<boolean> {
    const { count } = await prisma.videoRead.updateMany({ where: { ...scope, state: VIDEO_READ_STATE.DONE, claimedAt: claim, shownAssetId: null }, data: { shownAssetId: assetId, claimedAt: null } });
    return count === 1;
  },

  // ---- Using it (D6), trying again (D8) and the Drafts row (D10) ----

  /**
   * `DONE`, unused and not past its seven days to used: a compare-and-set on `usedAt IS NULL`, so of two devices one wins and the
   * other is told it was already used (D6). The instant is the token `release` is fenced by.
   */
  async markUsed(scope: Scope, at: Date): Promise<boolean> {
    const { count } = await prisma.videoRead.updateMany({
      where: { ...scope, state: VIDEO_READ_STATE.DONE, usedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: at } }] },
      data: { usedAt: at },
    });
    return count === 1;
  },

  /** A use that failed before it did its work is undone by the instant it set, so the shop can use the read again; false once anything moved it on. */
  async unuse(scope: Scope, at: Date): Promise<boolean> {
    const { count } = await prisma.videoRead.updateMany({ where: { ...scope, usedAt: at }, data: { usedAt: null } });
    return count === 1;
  },

  /** What a used read no longer keeps: the words and their hash. The frames' list stays until their images are gone (`clearFrames`), so the purge still finds any left. */
  async clearUsed(scope: Scope): Promise<void> {
    await prisma.videoRead.updateMany({ where: { ...scope, usedAt: { not: null } }, data: { text: null, numbers: Prisma.DbNull, wordsHash: null } });
  },

  /**
   * Try again (D8): `FAILED_PASSING` back to `QUEUED` (the video is still in the store) or `WAITING_UPLOAD` (it is not), the attempt
   * raised and the new reservation's row pointed at. A compare-and-set on the attempt seen, so a double tap moves it once. `createdAt`
   * is the attempt's own start, which the one-day waiting rule and the queue's staleness are measured from.
   */
  async retry(scope: Scope, attempt: number, writingId: string, to: typeof VIDEO_READ_STATE.QUEUED | typeof VIDEO_READ_STATE.WAITING_UPLOAD, now: Date, tx: Tx): Promise<VideoReadRow | null> {
    const { count } = await tx.videoRead.updateMany({
      where: { ...scope, state: VIDEO_READ_STATE.FAILED_PASSING, attempt },
      data: { state: to, attempt: attempt + 1, writingId, failure: null, claimedAt: null, uploadId: null, createdAt: now },
    });
    return count === 1 ? await this.find(scope, tx) : null;
  },

  /** The newest read of each of these products: what the Drafts row says of it (D10). */
  async newestOf(productIds: readonly string[]): Promise<Array<{ productId: string; state: VideoReadState; usedAt: Date | null; expiresAt: Date | null; createdAt: Date }>> {
    if (productIds.length === 0) return [];
    return await prisma.videoRead.findMany({
      where: { productId: { in: [...productIds] } },
      distinct: ["productId"],
      orderBy: [{ productId: "asc" }, { createdAt: "desc" }],
      select: { productId: true, state: true, usedAt: true, expiresAt: true, createdAt: true },
    });
  },

  // ---- The purge (D9) ----

  /** Reads still waiting for their upload after their day: nothing more will arrive. */
  async staleWaiting(before: Date): Promise<Array<{ id: string; uploadId: string | null }>> {
    return await prisma.videoRead.findMany({ where: { state: VIDEO_READ_STATE.WAITING_UPLOAD, createdAt: { lt: before } }, select: { id: true, uploadId: true }, take: PURGE_BATCH });
  },

  /**
   * Deletes a read that never got its video, its reservation released in the same transaction. The delete is a compare-and-set on
   * `WAITING_UPLOAD` and the release moves a ledger row only from `RESERVED`, so a second pass, or one racing `uploaded`, changes
   * nothing: the money is released exactly once. False when it moved.
   */
  async dropWaiting(id: string, release: (writingId: string, tx: Tx) => Promise<unknown>): Promise<boolean> {
    return await prisma.$transaction(async (tx) => {
      const read = await tx.videoRead.findFirst({ where: { id }, select: { writingId: true } });
      if (!read) return false;
      // The compare-and-set: of a purge and a racing `uploaded` exactly one moves the row, and only the purge's win releases the money.
      const { count } = await tx.videoRead.deleteMany({ where: { id, state: VIDEO_READ_STATE.WAITING_UPLOAD } });
      if (count === 1 && read.writingId) await release(read.writingId, tx);
      return count === 1;
    });
  },

  /** A read that can no longer answer and is not waiting: a lease long run out, or a job that never ran. */
  async staleActive(workingBefore: Date, queuedBefore: Date): Promise<Array<{ id: string; state: VideoReadState }>> {
    return (await prisma.videoRead.findMany({
      where: { OR: [{ state: VIDEO_READ_STATE.READING, claimedAt: { lt: workingBefore } }, { state: VIDEO_READ_STATE.QUEUED, createdAt: { lt: queuedBefore } }] },
      select: { id: true, state: true },
      take: PURGE_BATCH,
    })) as Array<{ id: string; state: VideoReadState }>;
  },

  /** `READING` or `QUEUED` to `FAILED_PASSING`, reservation released with it; false when it moved meanwhile. The video stays for Try again (D9). */
  async endStale(id: string, from: VideoReadState, workingBefore: Date, release: (writingId: string, tx: Tx) => Promise<unknown>): Promise<boolean> {
    return await prisma.$transaction(async (tx) => {
      const { count } = await tx.videoRead.updateMany({
        where: { id, state: from, ...(from === VIDEO_READ_STATE.READING ? { claimedAt: { lt: workingBefore } } : {}) },
        data: { state: VIDEO_READ_STATE.FAILED_PASSING, failure: VIDEO_FAILURE.UNAVAILABLE, claimedAt: null },
      });
      if (count !== 1) return false;
      const row = await tx.videoRead.findUniqueOrThrow({ where: { id }, select: { writingId: true } });
      if (row.writingId) await release(row.writingId, tx);
      return true;
    });
  },

  /**
   * Reads whose private video should be gone: `DONE` or `FAILED_FINAL`, never `FAILED_PASSING` (kept for Try again) and never a
   * `DONE` one still owed its shown copy (D7, D9). Recent only: the bucket's one-day rule has older ones.
   */
  async finishedSince(since: Date): Promise<string[]> {
    const rows = await prisma.videoRead.findMany({
      where: {
        createdAt: { gt: since },
        OR: [{ state: VIDEO_READ_STATE.FAILED_FINAL }, { state: VIDEO_READ_STATE.DONE, OR: [{ showToBuyers: false }, { shownAssetId: { not: null } }] }],
      },
      select: { id: true },
      orderBy: { createdAt: "asc" },
      take: PURGE_BATCH * 5,
    });
    return rows.map((row) => row.id);
  },

  /** Reads whose frames are past their use: expired unused, or used (D6 deletes a used read's, this catches what it left). */
  async withSpentFrames(now: Date): Promise<Array<{ id: string; frames: VideoFrame[] }>> {
    const rows = await prisma.videoRead.findMany({
      where: { frames: { not: Prisma.DbNull }, OR: [{ expiresAt: { lt: now } }, { usedAt: { lt: new Date(now.getTime() - SPENT_GRACE_MS) } }] },
      select: { id: true, frames: true },
      take: PURGE_BATCH,
    });
    return rows.map((row) => ({ id: row.id, frames: (row.frames as VideoFrame[] | null) ?? [] }));
  },

  async clearFrames(id: string): Promise<void> {
    await prisma.videoRead.updateMany({ where: { id }, data: { frames: Prisma.DbNull } });
  },

  /** Words nobody used by their seventh day, or that outlived their use, cleared from the read and the ledger's reply together (H2). */
  async clearWords(now: Date): Promise<number> {
    const rows = await prisma.videoRead.findMany({
      where: {
        OR: [{ text: { not: null } }, { numbers: { not: Prisma.DbNull } }],
        AND: [{ OR: [{ usedAt: { lt: new Date(now.getTime() - SPENT_GRACE_MS) } }, { expiresAt: { lt: now } }] }],
      },
      select: { id: true, writingId: true, usedAt: true },
      take: PURGE_BATCH,
    });
    for (const row of rows) {
      await prisma.$transaction(async (tx) => {
        await tx.videoRead.updateMany({ where: { id: row.id }, data: { text: null, numbers: Prisma.DbNull, wordsHash: null } });
        // A used read's suggestion is the product's now (its marks name this row): only what was said goes. An unused one's whole reply goes.
        if (row.writingId) await (row.usedAt ? writingRepository.clearTranscript(row.writingId, tx) : writingRepository.clearReply(row.writingId, tx));
      });
    }
    return rows.length;
  },

  /** A page of reads for the check that their product still exists, after `afterId`. */
  async page(afterId: string | null): Promise<Array<{ id: string; productId: string }>> {
    return await prisma.videoRead.findMany({ where: afterId ? { id: { gt: afterId } } : {}, select: { id: true, productId: true }, orderBy: { id: "asc" }, take: PURGE_BATCH });
  },

  /** A read of a product that no longer exists, deleted whatever its state, its reservation released with it; what it held is returned for its objects. */
  async removeOrphan(id: string, release: (writingId: string, tx: Tx) => Promise<unknown>): Promise<{ uploadId: string | null; frames: VideoFrame[] } | null> {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.videoRead.findUnique({ where: { id }, select: { writingId: true, uploadId: true, frames: true } });
      if (!row) return null;
      const { count } = await tx.videoRead.deleteMany({ where: { id } });
      if (count !== 1) return null;
      if (row.writingId) await release(row.writingId, tx);
      return { uploadId: row.uploadId, frames: (row.frames as VideoFrame[] | null) ?? [] };
    });
  },

  async deleteOlderThan(before: Date): Promise<number> {
    return (await prisma.videoRead.deleteMany({ where: { createdAt: { lt: before } } })).count;
  },
};
