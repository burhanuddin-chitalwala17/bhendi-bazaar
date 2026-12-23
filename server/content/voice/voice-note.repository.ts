import { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { writingRepository } from "@server/content/writing.repository";
import { VOICE_FAILURE, VOICE_STATE, type HeardNumber, type VoiceBox, type VoiceFailure, type VoiceMime, type VoiceState } from "@server/content/voice/voice.types";

/**
 * The one reader and writer of `VoiceNote` (Invariant 5; voice-input D2). Every query is scoped by `{ id, orgId, productId }`:
 * a note of another shop or product reads as not found. A move is a compare-and-set on the state it leaves.
 */
export interface VoiceNoteRow {
  id: string;
  orgId: string;
  userId: string;
  productId: string;
  box: VoiceBox;
  factKey: string | null;
  mime: VoiceMime;
  durationMs: number;
  state: VoiceState;
  failure: VoiceFailure | null;
  writingId: string | null;
  createdAt: Date;
  deliveredAt: Date | null;
}

const SELECT = { id: true, orgId: true, userId: true, productId: true, box: true, factKey: true, mime: true, durationMs: true, state: true, failure: true, writingId: true, createdAt: true, deliveredAt: true } as const;

/** What a note holds until delivered, and then no longer. */
export interface VoiceWords {
  text: string | null;
  numbers: HeardNumber[];
  partial: boolean;
  contactHeard: boolean;
}

export interface Scope {
  id: string;
  orgId: string;
  productId: string;
}

export interface NewVoiceNote {
  id: string;
  orgId: string;
  userId: string;
  productId: string;
  box: VoiceBox;
  factKey: string | null;
  mime: VoiceMime;
  durationMs: number;
  writingId: string;
}

type Tx = Prisma.TransactionClient;

/** A purge pass handles this many of each kind; the next day's run takes the rest. */
const PURGE_BATCH = 200;

export const voiceNoteRepository = {
  async create(note: NewVoiceNote, tx: Tx): Promise<VoiceNoteRow> {
    return (await tx.voiceNote.create({ data: note, select: SELECT })) as VoiceNoteRow;
  },

  async find(scope: Scope, tx: Tx | typeof prisma = prisma): Promise<VoiceNoteRow | null> {
    return (await tx.voiceNote.findFirst({ where: scope, select: SELECT })) as VoiceNoteRow | null;
  },

  /**
   * A box's notes that may still answer: queued or being written, or waiting for an upload whose link is still good. Try
   * again waits for them and never doubles (Q16); a note whose link has expired no longer holds the box.
   */
  async inFlight(productId: string, box: VoiceBox, factKey: string | null, linkedSince: Date, tx: Tx): Promise<number> {
    return await tx.voiceNote.count({
      where: {
        productId,
        box,
        factKey,
        OR: [{ state: { in: [VOICE_STATE.QUEUED, VOICE_STATE.WRITING] } }, { state: VOICE_STATE.WAITING_UPLOAD, createdAt: { gt: linkedSince } }],
      },
    });
  },

  /** `WAITING_UPLOAD` to `QUEUED`; false when it already moved (a second `uploaded`). */
  async queue(scope: Scope, tx: Tx): Promise<boolean> {
    const { count } = await tx.voiceNote.updateMany({ where: { ...scope, state: VOICE_STATE.WAITING_UPLOAD }, data: { state: VOICE_STATE.QUEUED } });
    return count === 1;
  },

  /** `WAITING_UPLOAD` to `FAILED_FINAL` with its reason; false when it already moved. */
  async failFinal(scope: Scope, failure: VoiceFailure, tx: Tx): Promise<boolean> {
    const { count } = await tx.voiceNote.updateMany({ where: { ...scope, state: VOICE_STATE.WAITING_UPLOAD }, data: { state: VOICE_STATE.FAILED_FINAL, failure } });
    return count === 1;
  },

  /** A box's notes written out and not yet received, oldest first (Q17). */
  async undelivered(orgId: string, productId: string, box: VoiceBox, factKey: string | null): Promise<VoiceNoteRow[]> {
    return (await prisma.voiceNote.findMany({
      where: { orgId, productId, box, factKey, state: VOICE_STATE.DONE, deliveredAt: null },
      orderBy: { createdAt: "asc" },
      select: SELECT,
    })) as VoiceNoteRow[];
  },

  /**
   * The words, once. A compare-and-set on `deliveredAt IS NULL` inside one transaction: of two devices asking together the
   * row lock lets one through, and the words are cleared before the lock is let go. Null for the one that lost, or a note that
   * is not written out.
   */
  async deliver(scope: Scope): Promise<(VoiceWords & { writingId: string | null }) | null> {
    return await prisma.$transaction(async (tx) => {
      const { count } = await tx.voiceNote.updateMany({ where: { ...scope, state: VOICE_STATE.DONE, deliveredAt: null }, data: { deliveredAt: new Date() } });
      if (count !== 1) return null;
      const row = await tx.voiceNote.findFirstOrThrow({ where: scope, select: { text: true, numbers: true, partial: true, contactHeard: true, writingId: true } });
      await tx.voiceNote.updateMany({ where: scope, data: { text: null, numbers: Prisma.DbNull } });
      // In the same transaction: what was said is kept nowhere once delivered, and a crash cannot leave it in the ledger (H1).
      if (row.writingId) await writingRepository.clearReply(row.writingId, tx);
      return { text: row.text, numbers: (row.numbers as HeardNumber[] | null) ?? [], partial: row.partial, contactHeard: row.contactHeard, writingId: row.writingId };
    });
  },

  // ---- The job and the purge (D4, D6) ----

  /**
   * `QUEUED` to `WRITING`, or a `WRITING` note whose lease has run out (a worker died after its claim), stamped with the claim's
   * instant, which is the token the job later settles with. Null when another worker holds it or the note is past writing.
   */
  async claim(scope: Scope, now: Date, leaseMs: number): Promise<Date | null> {
    const { count } = await prisma.voiceNote.updateMany({
      where: { ...scope, OR: [{ state: VOICE_STATE.QUEUED }, { state: VOICE_STATE.WRITING, claimedAt: { lt: new Date(now.getTime() - leaseMs) } }] },
      data: { state: VOICE_STATE.WRITING, claimedAt: now },
    });
    return count === 1 ? now : null;
  },

  /** `WRITING` to `DONE` with the words, only by the claim that holds the lease: a worker that lost it changes nothing. */
  async writtenOut(scope: Scope, claim: Date, words: VoiceWords): Promise<boolean> {
    const { count } = await prisma.voiceNote.updateMany({
      where: { ...scope, state: VOICE_STATE.WRITING, claimedAt: claim },
      data: { state: VOICE_STATE.DONE, text: words.text, numbers: words.numbers as unknown as Prisma.InputJsonValue, partial: words.partial, contactHeard: words.contactHeard },
    });
    return count === 1;
  },

  /** `WRITING` to a failure, by the claim that holds the lease. */
  async failWriting(scope: Scope, claim: Date, state: typeof VOICE_STATE.FAILED_PASSING | typeof VOICE_STATE.FAILED_FINAL, failure: VoiceFailure): Promise<boolean> {
    const { count } = await prisma.voiceNote.updateMany({ where: { ...scope, state: VOICE_STATE.WRITING, claimedAt: claim }, data: { state, failure } });
    return count === 1;
  },

  /** `WRITING` back to `QUEUED` by the claim that holds it, so a retried delivery can claim it at once instead of waiting out the lease. */
  async requeue(scope: Scope, claim: Date): Promise<boolean> {
    const { count } = await prisma.voiceNote.updateMany({ where: { ...scope, state: VOICE_STATE.WRITING, claimedAt: claim }, data: { state: VOICE_STATE.QUEUED, claimedAt: null } });
    return count === 1;
  },

  /** Notes still waiting after their link ran out: nothing more will arrive (D5). */
  async staleWaiting(before: Date): Promise<Array<{ id: string; writingId: string | null }>> {
    return await prisma.voiceNote.findMany({ where: { state: VOICE_STATE.WAITING_UPLOAD, createdAt: { lt: before } }, select: { id: true, writingId: true }, take: PURGE_BATCH });
  },

  /** Deletes a note that never got its recording, with its reservation released in the same transaction; false when it moved. */
  async dropWaiting(id: string, release: (writingId: string, tx: Tx) => Promise<unknown>): Promise<boolean> {
    return await prisma.$transaction(async (tx) => {
      const note = await tx.voiceNote.findFirst({ where: { id, state: VOICE_STATE.WAITING_UPLOAD }, select: { writingId: true } });
      if (!note) return false;
      const { count } = await tx.voiceNote.deleteMany({ where: { id, state: VOICE_STATE.WAITING_UPLOAD } });
      if (count === 1 && note.writingId) await release(note.writingId, tx);
      return count === 1;
    });
  },

  /** A note that can no longer answer and is not `WAITING_UPLOAD`: a lease that ran out long ago, or a job that never ran. */
  async staleActive(workingBefore: Date, queuedBefore: Date): Promise<Array<{ id: string; writingId: string | null; state: VoiceState }>> {
    return await prisma.voiceNote.findMany({
      where: { OR: [{ state: VOICE_STATE.WRITING, claimedAt: { lt: workingBefore } }, { state: VOICE_STATE.QUEUED, createdAt: { lt: queuedBefore } }] },
      select: { id: true, writingId: true, state: true },
      take: PURGE_BATCH,
    }) as Array<{ id: string; writingId: string | null; state: VoiceState }>;
  },

  /** `WRITING` or `QUEUED` to `FAILED_PASSING`, reservation released with it; false when it moved meanwhile. */
  async endStale(id: string, from: VoiceState, workingBefore: Date, release: (writingId: string, tx: Tx) => Promise<unknown>): Promise<boolean> {
    return await prisma.$transaction(async (tx) => {
      const { count } = await tx.voiceNote.updateMany({ where: { id, state: from, ...(from === VOICE_STATE.WRITING ? { claimedAt: { lt: workingBefore } } : {}) }, data: { state: VOICE_STATE.FAILED_PASSING, failure: VOICE_FAILURE.UNAVAILABLE } });
      if (count !== 1) return false;
      const note = await tx.voiceNote.findUniqueOrThrow({ where: { id }, select: { writingId: true } });
      if (note.writingId) await release(note.writingId, tx);
      return true;
    });
  },

  /** Finished notes whose recording may have been put back by a reused link; a note still in flight keeps its audio. */
  async objectsToDelete(since: Date, linkSpentBefore: Date): Promise<string[]> {
    const rows = await prisma.voiceNote.findMany({
      where: { state: { in: [VOICE_STATE.DONE, VOICE_STATE.FAILED_PASSING, VOICE_STATE.FAILED_FINAL] }, createdAt: { gt: since, lt: linkSpentBefore } },
      select: { id: true },
      orderBy: { createdAt: "asc" },
      take: PURGE_BATCH * 5,
    });
    return rows.map((row) => row.id);
  },

  /** Words nobody received, or that outlived their delivery, cleared from the note and the ledger's reply together (H1). */
  async clearWords(undeliveredBefore: Date, now: Date): Promise<number> {
    const rows = await prisma.voiceNote.findMany({
      where: { OR: [{ state: VOICE_STATE.DONE, deliveredAt: null, createdAt: { lt: undeliveredBefore } }, { deliveredAt: { not: null }, OR: [{ text: { not: null } }, { numbers: { not: Prisma.DbNull } }] }] },
      select: { id: true, writingId: true, deliveredAt: true },
      take: PURGE_BATCH,
    });
    for (const row of rows) {
      await prisma.$transaction(async (tx) => {
        await tx.voiceNote.updateMany({ where: { id: row.id }, data: { text: null, numbers: Prisma.DbNull, ...(row.deliveredAt ? {} : { deliveredAt: now }) } });
        if (row.writingId) await writingRepository.clearReply(row.writingId, tx);
      });
    }
    return rows.length;
  },


  /** The note's row for the job: what it needs to call and settle. */
  async forJob(scope: Scope): Promise<(VoiceNoteRow & { claimedAt: Date | null }) | null> {
    return (await prisma.voiceNote.findFirst({ where: scope, select: { ...SELECT, claimedAt: true } })) as (VoiceNoteRow & { claimedAt: Date | null }) | null;
  },

  async deleteOlderThan(before: Date): Promise<number> {
    return (await prisma.voiceNote.deleteMany({ where: { createdAt: { lt: before } } })).count;
  },
};
