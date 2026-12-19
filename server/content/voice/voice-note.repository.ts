import { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { writingRepository } from "@server/content/writing.repository";
import { VOICE_STATE, type HeardNumber, type VoiceBox, type VoiceFailure, type VoiceMime, type VoiceState } from "@server/content/voice/voice.types";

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
};
