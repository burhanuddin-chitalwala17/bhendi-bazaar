import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WritingState, type Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { categoryService } from "@server/catalog/category.service";
import { productService } from "@server/catalog/product.service";
import { VIDEO_LIMITS } from "@server/catalog/video";
import { isMissingBinary, overDuration, probeVideo, withFfmpegLock, type VideoProbe } from "@server/shared/ffmpeg";
import { writingRepository } from "@server/content/writing.repository";
import { writingPort } from "@server/content/writing/port";
import { WRITING_FAILURE, WRITING_PURPOSE, WRITING_TIER, WritingFailure, VIDEO_SEEN, type VideoReadReply, type WritingRequest, type WritingTier } from "@server/content/writing/writing.types";
import { abortParts, deleteObject, headObject, putObject, readObject } from "@server/content/private-media/private-object-store";
import { cutFrame, makeReadingCopy, READING_COPY_MAX_BYTES } from "@server/content/video/video-ffmpeg";
import { copyToLibrary } from "@server/content/video/video-shown";
import { videoReadRepository, type Scope, type VideoFound, type VideoReadRow } from "@server/content/video/video-read.repository";
import {
  VIDEO_FAILURE,
  VIDEO_MODEL_ID,
  VIDEO_READ_STATE,
  VIDEO_ROW_DAYS,
  VIDEO_WORDS_DAYS,
  frameKeyFor,
  videoKeyFor,
  videoSubjectKey,
  wordsHashOf,
  type VideoFailure,
  type VideoFrame,
} from "@server/content/video/video.types";
import type { VideoReadPayload } from "@server/shared/jobs/video-read.job";

/**
 * Reading one video and clearing what outlived it (video-input D4, D9). The read was checked and reserved at create, so the job
 * never asks the guard again: a feature switched off meanwhile lets it finish (ux.md D4 Refused). Every write after the claim is
 * fenced by the claim's instant, so a worker that lost its lease deletes nothing and clears nothing.
 */

/** A claim holds a read this long: Flex's three minutes, the standard call's deadline and the ffmpeg steps (D4.1). */
export const VIDEO_LEASE_MS = 10 * 60_000;
/** A `READING` read this long past its lease is moved to a passing failure by the purge (D9). */
export const VIDEO_STUCK_MS = 60 * 60_000;
const DAY_MS = 86_400_000;
/** A read still waiting for its upload after this long is the purge's to release (D9). The service's own constant is the same day. */
const WAITING_MS = DAY_MS;
/** The photos already on the draft that go with the video (Q11): the port's own ceiling for this purpose. */
const MAX_PHOTOS = 6;
/** Orphan check: pages of reads whose product is asked about, per run. */
const ORPHAN_PAGES = 100;
const CALL_SIGNAL_MS = 4 * 60_000;
const READING_MIME = "video/mp4";

type Tx = Prisma.TransactionClient;
/** A release for the repository's transactions: the ledger row goes back only from RESERVED, so doing it twice moves nothing. */
const releasing = (reason: string) => (writingId: string, tx: Tx) => writingRepository.release(writingId, VIDEO_MODEL_ID, reason, tx);

/** The model is called; a copy is made; ffmpeg's own failures read as the file's unless the binary or a timeout is ours. */
const isOurs = (error: unknown): boolean => isMissingBinary(error) || (error as { killed?: unknown } | null)?.killed === true;

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The product's hold on a file in the private store that stays is swept by the purge and the bucket's rules; the read's outcome does not wait on it. */
async function removeObject(key: string): Promise<void> {
  await deleteObject(key).catch((error: unknown) => console.error(`[video] could not delete ${key}: ${message(error)}`));
}

async function removeFrames(readId: string, frames: readonly VideoFrame[]): Promise<boolean> {
  let all = true;
  for (const frame of frames) {
    try {
      await deleteObject(frameKeyFor(readId, frame.n));
    } catch (error) {
      all = false;
      console.error(`[video] could not delete a frame of ${readId}: ${message(error)}`);
    }
  }
  return all;
}

/** One attempt at one tier, under the read's own key: the row `create` reserved (Flex) or the fallback's own (standard). */
async function attemptAt(read: VideoReadRow, request: WritingRequest, tier: WritingTier, scope: Scope, claim: Date): Promise<{ reply: VideoReadReply; writingId: string }> {
  const standard = tier === WRITING_TIER.STANDARD;
  const prepared = await writingPort.prepare({ ...request, tier, keyInputs: standard ? [...request.keyInputs!, "standard"] : request.keyInputs });
  // The Flex key is the one create reserved, so this finds that row; the standard call's is new, and the read's one reservation already
  // covered both (D8), so it is made here without asking the guard again.
  // The standard row and the read's pointer to it are one transaction, so a crash between them cannot leave a row holding money that
  // no release path can find.
  const reserved = standard
    ? await prisma.$transaction(async (tx) => {
        const made = await writingPort.reserve(prepared, tx);
        if (!(await videoReadRepository.setWriting(scope, claim, made.row.id, tx))) throw new WritingFailure(WRITING_FAILURE.UNAVAILABLE, "lease lost");
        return made;
      })
    : await writingPort.reserve(prepared);
  const result = await writingPort.runVideoRead(prepared, reserved, AbortSignal.timeout(CALL_SIGNAL_MS));
  return { reply: result.reply, writingId: result.writingId };
}

/** What a reply amounts to (D4.5, D4.7): the words as spoken, and nothing to offer when the video showed nothing and no one spoke. */
export function foundFrom(reply: VideoReadReply, photoIds: string[], now: Date): { found: Omit<VideoFound, "frames">; nothing: boolean } {
  const text = reply.transcript.text.trim();
  const heardNothing = reply.transcript.heard === "NOTHING" || reply.transcript.heard === "NOISE" || text === "";
  const nothing = reply.seen !== VIDEO_SEEN.CLEAR && heardNothing;
  const failure: VideoFailure | null = nothing ? (reply.seen === VIDEO_SEEN.DARK ? VIDEO_FAILURE.TOO_DARK : VIDEO_FAILURE.NOTHING_SHOWN) : null;
  return {
    nothing,
    found: {
      text: nothing || heardNothing ? null : text,
      numbers: nothing || heardNothing ? [] : reply.transcript.numbers,
      partial: !nothing && reply.transcript.heard === "PARTIAL",
      contactHeard: !nothing && reply.transcript.contactHeard,
      seen: reply.seen,
      failure,
      photoIds,
      wordsHash: nothing || heardNothing ? null : wordsHashOf(text),
      expiresAt: new Date(now.getTime() + VIDEO_WORDS_DAYS * DAY_MS),
    },
  };
}

export const videoRunService = {
  /** Returns what became of the read, for the job's log line. */
  async run(payload: VideoReadPayload, finalAttempt: boolean): Promise<string> {
    const scope: Scope = { id: payload.readId, orgId: payload.orgId, productId: payload.productId };
    const claim = await videoReadRepository.claim(scope, new Date(), VIDEO_LEASE_MS);
    if (!claim) return "not claimable";
    const read = await videoReadRepository.find(scope);
    if (!read) return "gone";
    const key = videoKeyFor(read.id);
    // The row the read holds now, and the one `create` reserved when the standard tier's own row replaced it: whichever is still RESERVED
    // goes back, and a settled one is left alone, so a read never ends holding money.
    const release = async (writingId: string, tx: Tx) => {
      await writingRepository.release(writingId, VIDEO_MODEL_ID, "the read ended without a call", tx);
      if (read.writingId && read.writingId !== writingId) await writingRepository.release(read.writingId, VIDEO_MODEL_ID, "the read ended without a call", tx);
    };
    const end = async (state: typeof VIDEO_READ_STATE.FAILED_PASSING | typeof VIDEO_READ_STATE.FAILED_FINAL, failure: VideoFailure): Promise<string> => {
      // A worker that lost its lease leaves the video and the row to the one that took the read.
      if (!(await videoReadRepository.end(scope, claim.at, state, failure, release))) return "lease lost";
      // Final: nothing will read it again. Passing: kept for Try again, and the bucket's one-day rule bounds it (D4.7).
      if (state === VIDEO_READ_STATE.FAILED_FINAL) await removeObject(key);
      return `${state} ${failure}`;
    };

    if (claim.shownOnly) return await this.finishShown(scope, claim.at, read);

    let dir: string | null = null;
    try {
      const facts = await productService.assistBasis(read.orgId, read.productId);
      if (!facts) {
        // The product is gone: the video goes, the reservation is released and the read is dropped (ux.md D4 Refused).
        if (!(await videoReadRepository.dropClaimed(scope, claim.at, release))) return "lease lost";
        await removeObject(key);
        return "product gone";
      }
      if (!(await headObject(key))) return await end(VIDEO_READ_STATE.FAILED_PASSING, VIDEO_FAILURE.UNAVAILABLE);

      dir = await mkdtemp(join(tmpdir(), "bb-video-read-"));
      const sourcePath = join(dir, "source");
      const original = await readObject(key, VIDEO_LIMITS.maxUploadBytes);
      await writeFile(sourcePath, original);

      let probe: VideoProbe;
      let copy: Buffer;
      try {
        ({ probe, copy } = await withFfmpegLock(async () => {
          const probed = await probeVideo(sourcePath);
          if (overDuration(probed, VIDEO_LIMITS.maxDurationMs)) throw new Error("over the limit");
          return { probe: probed, copy: await readFile(await makeReadingCopy(sourcePath, dir!)) };
        }));
      } catch (error) {
        if (isOurs(error)) throw error;
        // A file ffmpeg cannot read, or past the limits: refused for good, its reservation released (D4.2).
        return await end(VIDEO_READ_STATE.FAILED_FINAL, VIDEO_FAILURE.UNREADABLE);
      }
      if (copy.byteLength > READING_COPY_MAX_BYTES) return await end(VIDEO_READ_STATE.FAILED_FINAL, VIDEO_FAILURE.TOO_LARGE);

      const photoIds = facts.photoAssetIds.slice(0, MAX_PHOTOS);
      const request: WritingRequest = {
        purpose: WRITING_PURPOSE.VIDEO_READ,
        orgId: read.orgId,
        subjectKey: videoSubjectKey(read.id),
        attempt: read.attempt,
        input: { notes: "", categories: await categoryService.leafPaths() },
        imageAssetIds: photoIds,
        video: { bytes: copy, mimeType: READING_MIME, durationMs: probe.durationMs },
        // The read id and object key, never the video: the row was reserved at create, before it existed (D4).
        keyInputs: [read.id, key],
      };
      let reply: VideoReadReply;
      let writingId: string;
      try {
        try {
          ({ reply, writingId } = await attemptAt(read, request, WRITING_TIER.FLEX, scope, claim.at));
        } catch (error) {
          // Flex is preview and best effort: anything but a safety refusal goes to the standard tier once, including a redelivery
          // that finds its Flex row already failed (bulk-photo-drop D3).
          if (!(error instanceof WritingFailure) || error.kind === WRITING_FAILURE.REFUSED) throw error;
          ({ reply, writingId } = await attemptAt(read, request, WRITING_TIER.STANDARD, scope, claim.at));
        }
      } catch (error) {
        if (!(error instanceof WritingFailure)) throw error;
        // The row may still be RESERVED (refused before the call): `end` releases whichever row the read now holds. No-op once settled.
        return await end(VIDEO_READ_STATE.FAILED_PASSING, VIDEO_FAILURE.UNAVAILABLE);
      }
      // A reply of the wrong shape is settled DROPPED and empty: a failure to read, not a silent video.
      if ((await writingRepository.findById(writingId))?.state === WritingState.DROPPED) return await end(VIDEO_READ_STATE.FAILED_PASSING, VIDEO_FAILURE.UNAVAILABLE);

      // A replayed row whose reply was cleared has nothing to read: a failure to read, not a crash.
      if (!reply?.transcript) return await end(VIDEO_READ_STATE.FAILED_PASSING, VIDEO_FAILURE.UNAVAILABLE);
      const { found, nothing } = foundFrom(reply, photoIds, new Date());
      // Frames are cut from the original, never from what the model saw (D5, D4.6); one that fails is left out, never the read.
      const frames: VideoFrame[] = [];
      if (!nothing && reply.seen === VIDEO_SEEN.CLEAR) {
        for (const moment of reply.moments) {
          const n = frames.length + 1;
          try {
            const bytes = await withFfmpegLock(async () => await readFile(await cutFrame(sourcePath, dir!, n, moment.atMs)));
            await putObject(frameKeyFor(read.id, n), bytes, "image/jpeg");
            frames.push({ n, atMs: moment.atMs, caption: moment.caption });
          } catch (error) {
            if (isMissingBinary(error)) throw error;
            console.error(`[video] frame ${n} of ${read.id} left out: ${message(error)}`);
          }
        }
      }
      const wantsShown = read.showToBuyers;
      const finished = await videoReadRepository.finish(scope, claim.at, { ...found, frames }, wantsShown);
      // A lost lease means another worker has the read; the video and frames are theirs to deal with.
      if (!finished) return "lease lost";
      // Only the claim that finished the read clears what the ledger kept of a read with nothing to offer.
      if (nothing) await writingRepository.clearReply(writingId);
      if (!wantsShown) {
        await removeObject(key);
        return nothing ? `DONE ${found.failure}` : "DONE";
      }
      return await this.copyShown(scope, claim.at, read, original);
    } catch (error) {
      // Whichever state the read reached, the lease is let go so the queue's retry takes it at once (a `DONE` read owed its shown copy
      // is claimable again; a `READING` one goes back to `QUEUED`). Each is a compare-and-set on this claim, so one that moved changes nothing.
      if (!finalAttempt) {
        await videoReadRepository.requeue(scope, claim.at);
        await videoReadRepository.unclaim(scope, claim.at);
        throw error;
      }
      await videoReadRepository.unclaim(scope, claim.at);
      console.error(`[video] ${read.id} failed on its last attempt: ${message(error)}`);
      return await end(VIDEO_READ_STATE.FAILED_PASSING, VIDEO_FAILURE.UNAVAILABLE);
    } finally {
      if (dir) await rm(dir, { recursive: true, force: true });
    }
  },

  /** The shown copy, once: through catalog (D7), then `shownAssetId` as a compare-and-set, and only then the private video goes. */
  async copyShown(scope: Scope, claim: Date, read: VideoReadRow, original: Buffer): Promise<string> {
    const assetId = await copyToLibrary(read, original);
    if (!assetId) {
      // Nothing to make it with yet: the lease is let go and the read waits, claimable for this alone (D4.1).
      await videoReadRepository.unclaim(scope, claim);
      return "DONE, shown copy pending";
    }
    if (!(await videoReadRepository.setShown(scope, claim, assetId))) return "lease lost";
    await removeObject(videoKeyFor(read.id));
    return "DONE, shown copy made";
  },

  /** A `DONE` read claimed for its shown copy alone: the original is read again, the copy is made once, the video then goes (D4.1, H8). */
  async finishShown(scope: Scope, claim: Date, read: VideoReadRow): Promise<string> {
    try {
      if (!(await headObject(videoKeyFor(read.id)))) {
        await videoReadRepository.unclaim(scope, claim);
        return "original gone";
      }
      return await this.copyShown(scope, claim, read, await readObject(videoKeyFor(read.id), VIDEO_LIMITS.maxUploadBytes));
    } catch (error) {
      await videoReadRepository.unclaim(scope, claim);
      throw error;
    }
  },

  /**
   * The video half of the daily clean-up (D9). Each step is its own, so one that fails does not hold back the rest; counts are for
   * the log, and the first failure is thrown after every step has run.
   */
  async purge(now: Date): Promise<Record<string, number>> {
    const counts = { waitingReleased: 0, stuckEnded: 0, videosDeleted: 0, framesDeleted: 0, wordsCleared: 0, orphansDropped: 0, rowsDeleted: 0 };
    const workingBefore = new Date(now.getTime() - VIDEO_LEASE_MS - VIDEO_STUCK_MS);
    const failures: unknown[] = [];
    const step = async (name: string, work: () => Promise<void>) => {
      try {
        await work();
      } catch (error) {
        console.error(`[video] purge step ${name} failed: ${message(error)}`);
        failures.push(error);
      }
    };

    await step("waiting", async () => {
      for (const waiting of await videoReadRepository.staleWaiting(new Date(now.getTime() - WAITING_MS))) {
        // The row goes first: if `uploaded` won the race the read is queued and its video must stay. The release is a compare-and-set
        // on RESERVED, so a second pass changes nothing: the money comes back once.
        if (!(await videoReadRepository.dropWaiting(waiting.id, releasing("the video never arrived")))) continue;
        if (waiting.uploadId) await abortParts(videoKeyFor(waiting.id), waiting.uploadId).catch((error: unknown) => console.error(`[video] could not abort ${waiting.id}: ${message(error)}`));
        await removeObject(videoKeyFor(waiting.id));
        counts.waitingReleased += 1;
      }
    });

    await step("stuck", async () => {
      for (const stale of await videoReadRepository.staleActive(workingBefore, new Date(now.getTime() - DAY_MS))) {
        // The video stays for Try again (D9); only the money and the state move.
        if (await videoReadRepository.endStale(stale.id, stale.state, workingBefore, releasing("the video was never read"))) counts.stuckEnded += 1;
      }
    });

    // A signed link reused after a read moved on could put a video back; the window is the bucket's own day plus one.
    await step("videos", async () => {
      for (const id of await videoReadRepository.finishedSince(new Date(now.getTime() - 2 * DAY_MS))) {
        if (await headObject(videoKeyFor(id))) {
          await removeObject(videoKeyFor(id));
          counts.videosDeleted += 1;
        }
      }
    });

    await step("frames", async () => {
      for (const spent of await videoReadRepository.withSpentFrames(now)) {
        // A frame that would not delete is tried again tomorrow: the row keeps its list until every one is gone.
        if (await removeFrames(spent.id, spent.frames)) {
          await videoReadRepository.clearFrames(spent.id);
          counts.framesDeleted += spent.frames.length;
        }
      }
    });

    await step("words", async () => {
      counts.wordsCleared = await videoReadRepository.clearWords(now);
    });

    await step("orphans", async () => {
      let after: string | null = null;
      for (let page = 0; page < ORPHAN_PAGES; page++) {
        const reads = await videoReadRepository.page(after);
        if (reads.length === 0) break;
        for (const read of reads) {
          if (await productService.ownerOf(read.productId)) continue;
          const held = await videoReadRepository.removeOrphan(read.id, releasing("the product was removed"));
          if (!held) continue;
          if (held.uploadId) await abortParts(videoKeyFor(read.id), held.uploadId).catch(() => undefined);
          await removeObject(videoKeyFor(read.id));
          await removeFrames(read.id, held.frames);
          counts.orphansDropped += 1;
        }
        after = reads[reads.length - 1]!.id;
      }
    });

    await step("rows", async () => {
      counts.rowsDeleted = await videoReadRepository.deleteOlderThan(new Date(now.getTime() - VIDEO_ROW_DAYS * DAY_MS));
    });

    if (failures.length > 0) throw failures[0];
    return counts;
  },
};
