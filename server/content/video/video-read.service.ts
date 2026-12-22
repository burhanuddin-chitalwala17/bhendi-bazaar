import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { videoReadSpec } from "@server/shared/jobs/video-read.job";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { productService } from "@server/catalog/product.service";
import { VIDEO_LIMITS } from "@server/catalog/video";
import { writingRepository } from "@server/content/writing.repository";
import { assertWithin, SPEND_KIND } from "@server/content/writing/spend-guard";
import { rateFor } from "@server/content/generation/exchange-rate";
import { priceFor, writingModelById } from "@server/content/writing/registry";
import { tokenPriceMicroUsd, writingPaise } from "@server/content/writing/pricing";
import { WRITING_TIER } from "@server/content/writing/writing.types";
import { abortParts, completeParts, deleteObject, headObject, listParts, presignGet, presignPart, startParts, UploadGone, UploadRejected } from "@server/content/private-media/private-object-store";
import { videoReadRepository, type Scope, type VideoReadRow } from "@server/content/video/video-read.repository";
import type { VideoPartsInput } from "@/lib/validation/schemas/video-read.schema";
import {
  VIDEO_AUDIO_TOKENS_PER_SECOND,
  VIDEO_FAILURE,
  VIDEO_FRAME_TOKENS_PER_SECOND,
  VIDEO_MAX_OUTPUT_TOKENS,
  VIDEO_MODEL_ID,
  VIDEO_PART_BYTES,
  VIDEO_PHOTO_TOKENS,
  VIDEO_PROMPT_TOKENS,
  VIDEO_PROMPT_VERSION,
  VIDEO_READ_PURPOSE,
  VIDEO_READ_STATE,
  frameKeyFor,
  videoIdempotencyKey,
  videoKeyFor,
  videoSubjectKey,
  type VideoCancelDTO,
  type VideoPartLinksDTO,
  type VideoReadDTO,
  type VideoUploadDTO,
} from "@server/content/video/video.types";

/**
 * A video read's server half (video-input D1, D3): reserve it, hand out the parts' links, finish the upload and queue the job,
 * answer the device's read, cancel. Counting a product is listing's (`video-ask.service.ts`, D8), which opens the transaction and
 * calls `create` inside it. The video is never a media asset; reading it is the next unit's job.
 */

/** The caller: who is acting for which shop on which product. The org is the verified membership's, or the product's own for the team. */
export interface VideoCaller {
  orgId: string;
  userId: string;
  productId: string;
}

export interface VideoReadInput {
  askId: string;
  mime: string;
  durationMs: number;
  bytes: number;
  showToBuyers: boolean;
}

/** A read still waiting for its upload after this long is the purge's to release (D9); until then it holds the product's one slot. */
export const VIDEO_WAITING_MS = 24 * 3_600_000;

const partCountOf = (bytes: number) => Math.ceil(bytes / VIDEO_PART_BYTES);

/**
 * What a read can cost at most, in paise, at the price in force now and today's rate: the Flex call and, if it fails to answer,
 * the one standard-tier call after it (D8), priced before any video exists.
 */
export function worstReadPaise(at: Date, paisePerUsd: number): number {
  const model = writingModelById(VIDEO_MODEL_ID);
  if (!model) throw new Error(`${VIDEO_MODEL_ID} is not in the writing registry`);
  const seconds = VIDEO_LIMITS.maxDurationMs / 1000;
  const usage = {
    inputTokens: Math.ceil(seconds * (VIDEO_FRAME_TOKENS_PER_SECOND + VIDEO_AUDIO_TOKENS_PER_SECOND)) + VIDEO_PHOTO_TOKENS + VIDEO_PROMPT_TOKENS,
    outputTokens: VIDEO_MAX_OUTPUT_TOKENS,
    thinkingTokens: 0,
  };
  const flex = tokenPriceMicroUsd(priceFor(model, WRITING_TIER.FLEX), usage, at);
  const standard = tokenPriceMicroUsd(priceFor(model, WRITING_TIER.STANDARD), usage, at);
  return writingPaise(flex + standard, paisePerUsd);
}

const scopeOf = (caller: VideoCaller, id: string): Scope => ({ id, orgId: caller.orgId, productId: caller.productId });

async function readOf(caller: VideoCaller, readId: string): Promise<VideoReadRow> {
  // A read of another shop or product reads as not found, never as forbidden.
  const row = await videoReadRepository.find(scopeOf(caller, readId));
  if (!row) throw new NotFoundError("Video not found");
  return row;
}

async function owned(caller: VideoCaller): Promise<void> {
  if ((await productService.ownerOf(caller.productId)) !== caller.orgId) throw new NotFoundError("Product not found");
}

const uploadDto = (row: VideoReadRow): VideoUploadDTO => ({ readId: row.id, state: row.state, partBytes: VIDEO_PART_BYTES, partCount: partCountOf(row.bytes), maxBytes: VIDEO_LIMITS.maxUploadBytes });

/** The reservation's ledger row, released in the read's own transaction so a read never ends with its money still held. */
async function release(row: VideoReadRow, reason: string, tx: Prisma.TransactionClient): Promise<void> {
  if (row.writingId) await writingRepository.release(row.writingId, VIDEO_MODEL_ID, reason, tx);
}

/** What the device may see: the words and frames only while they are there to be used (D5). */
async function readDto(row: VideoReadRow, now: Date): Promise<VideoReadDTO> {
  const expired = row.state === VIDEO_READ_STATE.DONE && !!row.expiresAt && row.expiresAt <= now;
  const offered = row.state === VIDEO_READ_STATE.DONE && !row.usedAt && !expired;
  return {
    id: row.id,
    productId: row.productId,
    state: row.state,
    failure: row.failure,
    attempt: row.attempt,
    showToBuyers: row.showToBuyers,
    seen: offered ? row.seen : null,
    text: offered ? row.text : null,
    numbers: offered ? row.numbers : [],
    partial: offered ? row.partial : false,
    contactHeard: offered ? row.contactHeard : false,
    frames: offered ? await Promise.all(row.frames.map(async (frame) => ({ ...frame, url: await presignGet(frameKeyFor(row.id, frame.n)) }))) : [],
    expiresAt: row.expiresAt?.toISOString() ?? null,
    used: !!row.usedAt,
    expired,
  };
}

/** Start an upload for the read, or find the one a racing call started. Returns the id that stands. */
async function ensureUpload(row: VideoReadRow, caller: VideoCaller, replacing: string | null): Promise<string> {
  const started = await startParts(videoKeyFor(row.id), row.mime);
  if (await videoReadRepository.swapUploadId(scopeOf(caller, row.id), replacing, started)) return started;
  // Another call started one first (or the read moved on): ours is thrown away and theirs is used.
  await abortParts(videoKeyFor(row.id), started).catch(() => undefined);
  const now = await videoReadRepository.find(scopeOf(caller, row.id));
  if (!now || now.state !== VIDEO_READ_STATE.WAITING_UPLOAD || !now.uploadId) throw new ConflictError("This video is no longer waiting for its upload.");
  return now.uploadId;
}

export const videoReadService = {
  /** Whether this shop's product already has a read that holds its one slot (D1, H9). Under the shop's lock, in listing's transaction. */
  async inProgress(tx: Prisma.TransactionClient, productId: string, now: Date): Promise<boolean> {
    return (await videoReadRepository.inProgress(productId, new Date(now.getTime() - VIDEO_WAITING_MS), tx)) > 0;
  },

  /** The day's rate and the most a read can cost at it, before the transaction opens; null when no rate is stored (D8). */
  async pricing(now: Date): Promise<{ worstPaise: number; rateDay: Date } | null> {
    const rate = await rateFor(now);
    return rate ? { worstPaise: worstReadPaise(now, rate.paisePerUsd), rateDay: rate.day } : null;
  },

  /**
   * Inside listing's transaction, after it took the shop's lock and counted: check the money at the worst case, reserve the ledger
   * row and make the read (D8). Throws `SpendRefused`, which rolls the transaction back.
   */
  async create(tx: Prisma.TransactionClient, caller: VideoCaller, input: VideoReadInput, priced: { worstPaise: number; rateDay: Date }, now: Date): Promise<VideoReadRow> {
    const readId = randomUUID();
    await assertWithin(tx, { orgId: caller.orgId, kind: SPEND_KIND.WRITING, worstPaise: priced.worstPaise, now });
    const reserved = await writingRepository.reserve(
      {
        idempotencyKey: videoIdempotencyKey(readId, 1),
        purpose: VIDEO_READ_PURPOSE,
        orgId: caller.orgId,
        subjectKey: videoSubjectKey(readId),
        attempt: 1,
        modelId: VIDEO_MODEL_ID,
        tier: WRITING_TIER.FLEX,
        promptVersion: VIDEO_PROMPT_VERSION,
        reservedPaise: priced.worstPaise,
        rateDay: priced.rateDay,
      },
      tx,
    );
    return await videoReadRepository.create({ id: readId, orgId: caller.orgId, userId: caller.userId, productId: caller.productId, ...input, writingId: reserved.row.id }, tx);
  },

  /** After the create committed: begin the multipart upload. A failure is not the create's: the parts call begins it then. */
  async begin(row: VideoReadRow): Promise<VideoUploadDTO> {
    try {
      const started = await startParts(videoKeyFor(row.id), row.mime);
      const kept = await videoReadRepository.swapUploadId({ id: row.id, orgId: row.orgId, productId: row.productId }, null, started);
      if (!kept) await abortParts(videoKeyFor(row.id), started).catch(() => undefined);
    } catch (error) {
      console.error(`[video] could not begin the upload of ${row.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
    return uploadDto(row);
  },

  /** A seen ask id's read, so a second tap answers the first's (D3). */
  async replay(caller: VideoCaller, askId: string, tx?: Prisma.TransactionClient): Promise<VideoUploadDTO | null> {
    const row = await videoReadRepository.byAskId(caller.orgId, caller.productId, askId, tx);
    return row ? uploadDto(row) : null;
  },

  /**
   * Links for the parts the device is about to send, and what the store already holds (D3). Starts the upload when none is begun,
   * and again, from the first part, when the bucket's one-day rule has thrown it away.
   */
  async parts(caller: VideoCaller, readId: string, input: VideoPartsInput): Promise<VideoPartLinksDTO> {
    const row = await readOf(caller, readId);
    if (row.state !== VIDEO_READ_STATE.WAITING_UPLOAD) throw new ConflictError("This video is no longer waiting for its upload.");
    const count = partCountOf(row.bytes);
    if (input.partNumbers.some((n) => n > count)) throw new DomainError(`This video has ${count} parts.`, { status: 422, field: "partNumbers" });
    let uploadId = row.uploadId ?? (await ensureUpload(row, caller, null));
    let received: Array<{ partNumber: number; size: number }> = [];
    let restarted = false;
    try {
      received = (await listParts(videoKeyFor(row.id), uploadId)).map(({ partNumber, size }) => ({ partNumber, size }));
    } catch (error) {
      if (!(error instanceof UploadGone)) throw error;
      uploadId = await ensureUpload(row, caller, uploadId);
      restarted = true;
    }
    const key = videoKeyFor(row.id);
    const links = await Promise.all(input.partNumbers.map(async (partNumber) => ({ partNumber, url: await presignPart(key, uploadId, partNumber) })));
    return { links, received, restarted };
  },

  /**
   * The device says every part is up. The parts' real sizes are summed: past 200 MB the upload is aborted and the read ends,
   * its reservation released; otherwise the upload is completed and the read queued with its job in one transaction. Core, not a
   * paid route: it finishes what `create` paid for.
   */
  async uploaded(caller: VideoCaller, readId: string): Promise<VideoReadDTO> {
    const row = await readOf(caller, readId);
    // A second call (a retry after a lost answer) finds it moved and reports where it is.
    if (row.state !== VIDEO_READ_STATE.WAITING_UPLOAD) return await readDto(row, new Date());
    if (!row.uploadId) throw new ConflictError("The video hasn't arrived yet.");
    const key = videoKeyFor(row.id);
    let received;
    try {
      received = await listParts(key, row.uploadId);
    } catch (error) {
      if (!(error instanceof UploadGone)) throw error;
      // A completed upload lists as gone: a first call that completed it and then failed to queue it is finished here, not re-sent.
      if (await headObject(key)) return await this.queueCompleted(caller, row);
      throw new ConflictError("The upload expired. Start it again.");
    }
    const total = received.reduce((sum, part) => sum + part.size, 0);
    if (total > VIDEO_LIMITS.maxUploadBytes) {
      await abortParts(key, row.uploadId);
      await prisma.$transaction(async (tx) => {
        if (await videoReadRepository.failFinal(scopeOf(caller, row.id), VIDEO_FAILURE.TOO_LARGE, tx)) await release(row, VIDEO_FAILURE.TOO_LARGE, tx);
      });
      return await readDto(await readOf(caller, readId), new Date());
    }
    const inOrder = received.length > 0 && received.every((part, index) => part.partNumber === index + 1);
    // Fewer bytes than the device declared is a video cut short: it has not all arrived, and a truncated file would only fail the read.
    if (!inOrder || total < row.bytes) throw new ConflictError("The video hasn't fully arrived yet.");
    try {
      await completeParts(key, row.uploadId, received);
    } catch (error) {
      if (error instanceof UploadGone) throw new ConflictError("The upload expired. Start it again.");
      if (error instanceof UploadRejected) throw new ConflictError("The video hasn't fully arrived yet.");
      throw error;
    }
    return await this.queueCompleted(caller, row);
  },

  /** The upload is whole in the store: move the read to `QUEUED` with its job in one transaction. */
  async queueCompleted(caller: VideoCaller, row: VideoReadRow): Promise<VideoReadDTO> {
    const queued = await prisma.$transaction(async (tx) => {
      if (!(await videoReadRepository.queue(scopeOf(caller, row.id), tx))) return false;
      await enqueue(tx, videoReadSpec, { orgId: row.orgId, productId: row.productId, readId: row.id });
      return true;
    });
    // Cancel won the race: the completed object has no read to belong to.
    if (!queued) await deleteObject(videoKeyFor(row.id)).catch(() => undefined);
    return await readDto((await videoReadRepository.find(scopeOf(caller, row.id))) ?? row, new Date());
  },

  /** One read, as the device may see it (D5). */
  async read(caller: VideoCaller, readId: string): Promise<VideoReadDTO> {
    return await readDto(await readOf(caller, readId), new Date());
  },

  /** The product's newest read, or null when there is none (D5). */
  async latest(caller: VideoCaller): Promise<VideoReadDTO | null> {
    await owned(caller);
    const row = await videoReadRepository.latest(caller.orgId, caller.productId);
    return row ? await readDto(row, new Date()) : null;
  },

  /**
   * Cancel (D3): a compare-and-set on `WAITING_UPLOAD`, so a racing `uploaded` wins and the read goes on. The money comes back;
   * the product stays counted for the day, since Cancel is the shop's choice.
   */
  async cancel(caller: VideoCaller, readId: string): Promise<VideoCancelDTO> {
    const row = await readOf(caller, readId);
    const removed = await prisma.$transaction(async (tx) => {
      if (!(await videoReadRepository.removeWaiting(scopeOf(caller, row.id), tx))) return false;
      await release(row, "cancelled by the shop", tx);
      return true;
    });
    if (!removed) return { cancelled: false, state: (await videoReadRepository.find(scopeOf(caller, readId)))?.state ?? null };
    if (row.uploadId) await abortParts(videoKeyFor(row.id), row.uploadId).catch(() => undefined);
    await deleteObject(videoKeyFor(row.id)).catch(() => undefined);
    return { cancelled: true, state: null };
  },
};
