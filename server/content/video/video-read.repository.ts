import { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { VIDEO_READ_STATE, type VideoFailure, type VideoFrame, type VideoReadState, type VideoSeen } from "@server/content/video/video.types";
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
  shownAssetId: string | null;
  usedAt: Date | null;
  createdAt: Date;
  expiresAt: Date | null;
}

const SELECT = {
  id: true, orgId: true, userId: true, productId: true, askId: true, showToBuyers: true, mime: true, durationMs: true, bytes: true,
  uploadId: true, state: true, failure: true, attempt: true, writingId: true, text: true, numbers: true, partial: true,
  contactHeard: true, frames: true, seen: true, shownAssetId: true, usedAt: true, createdAt: true, expiresAt: true,
} as const;

type Selected = Prisma.VideoReadGetPayload<{ select: typeof SELECT }>;

const toRow = (row: Selected): VideoReadRow => ({
  ...row,
  numbers: (row.numbers as HeardNumber[] | null) ?? [],
  frames: (row.frames as VideoFrame[] | null) ?? [],
});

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
};
