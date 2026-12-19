import { randomUUID } from "node:crypto";
import { prisma } from "@server/shared/prisma";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { voiceTranscribeSpec } from "@server/shared/jobs/voice-transcribe.job";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { productService } from "@server/catalog/product.service";
import { featureAccessService } from "@server/subscriptions/feature-access.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { writingRepository } from "@server/content/writing.repository";
import { assertWithin, lockShop, SPEND_KIND, SpendRefused } from "@server/content/writing/spend-guard";
import { rateFor } from "@server/content/generation/exchange-rate";
import { priceFor, writingModelById } from "@server/content/writing/registry";
import { tokenPriceMicroUsd, writingPaise } from "@server/content/writing/pricing";
import { WRITING_TIER } from "@server/content/writing/writing.types";
import { deleteVoice, headVoice, presignVoiceUpload } from "@server/content/voice/voice-object-store";
import { voiceNoteRepository, type Scope, type VoiceNoteRow } from "@server/content/voice/voice-note.repository";
import type { VoiceNoteCreateInput } from "@/lib/validation/schemas/voice-note.schema";
import {
  VOICE_AUDIO_TOKENS_PER_SECOND,
  VOICE_FAILURE,
  VOICE_LINK_SECONDS,
  VOICE_MAX_BYTES,
  VOICE_MAX_DURATION_MS,
  VOICE_MAX_OUTPUT_TOKENS,
  VOICE_MODEL_ID,
  VOICE_PROMPT_TOKENS,
  VOICE_PROMPT_VERSION,
  VOICE_REASON_PATH,
  VOICE_REFUSAL,
  VOICE_STATE,
  VOICE_TRANSCRIBE_PURPOSE,
  voiceIdempotencyKey,
  voiceKeyFor,
  voiceSubjectKey,
  type VoiceBox,
  type VoiceDeliveryDTO,
  type VoiceFailure,
  type VoiceMime,
  type VoiceNoteDTO,
  type VoiceRefusal,
  type VoiceUploadDTO,
} from "@server/content/voice/voice.types";

/**
 * A spoken note's server half (voice-input D1-D3, D5, D6): reserve and hand out the upload link, check what arrived and
 * queue the job, answer the device's state read, and give the words once. The recording is never a media asset. Writing
 * it out is the job's (a later unit); here a note is paid for before anything is uploaded (D5).
 */

/** The caller: who is acting for which shop on which product. The org is the verified membership's, or the product's own for the team. */
export interface VoiceCaller {
  orgId: string;
  userId: string;
  productId: string;
}

const dto = (row: VoiceNoteRow): VoiceNoteDTO => ({ id: row.id, box: row.box, factKey: row.factKey, state: row.state, failure: row.failure });

const refused = (reason: VoiceRefusal, message: string) => new DomainError(message, { status: 429, details: [{ path: VOICE_REASON_PATH, message: reason }] });

/** The most one note can cost, in paise, at the price in force now and today's rate: priced before any audio exists. */
const VOICE_MAX_DURATION_SECONDS = VOICE_MAX_DURATION_MS / 1000;

export function worstNotePaise(at: Date, paisePerUsd: number): number {
  const model = writingModelById(VOICE_MODEL_ID);
  if (!model) throw new Error(`${VOICE_MODEL_ID} is not in the writing registry`);
  const inputTokens = Math.ceil(VOICE_MAX_DURATION_SECONDS * VOICE_AUDIO_TOKENS_PER_SECOND) + VOICE_PROMPT_TOKENS;
  const micro = tokenPriceMicroUsd(priceFor(model, WRITING_TIER.STANDARD), { inputTokens, outputTokens: VOICE_MAX_OUTPUT_TOKENS, thinkingTokens: 0 }, at);
  return writingPaise(micro, paisePerUsd);
}

async function owned(caller: VoiceCaller): Promise<void> {
  // A product of another shop reads as not found, never as forbidden.
  if ((await productService.ownerOf(caller.productId)) !== caller.orgId) throw new NotFoundError("Product not found");
}

async function noteOf(caller: VoiceCaller, noteId: string): Promise<VoiceNoteRow> {
  const row = await voiceNoteRepository.find({ id: noteId, orgId: caller.orgId, productId: caller.productId });
  if (!row) throw new NotFoundError("Note not found");
  return row;
}

const scopeOf = (caller: VoiceCaller, id: string): Scope => ({ id, orgId: caller.orgId, productId: caller.productId });

/** The reservation's ledger row, released in the note's own transaction so a note never ends with its money still held. */
async function release(row: VoiceNoteRow, reason: string, tx: Parameters<typeof voiceNoteRepository.failFinal>[2]): Promise<void> {
  if (row.writingId) await writingRepository.release(row.writingId, VOICE_MODEL_ID, reason, tx);
}

export const voiceService = {
  /** Reserve the note at its worst case under the shop's lock, then hand out one ten-minute link (D3, D5). */
  async create(caller: VoiceCaller, input: VoiceNoteCreateInput): Promise<VoiceUploadDTO> {
    await owned(caller);
    await featureAccessService.assert(caller.orgId, FEATURE.AI_LISTING);
    const now = new Date();
    const rate = await rateFor(now);
    if (!rate) throw refused(VOICE_REFUSAL.UNAVAILABLE, "Voice notes aren't available right now. You can still type.");
    const worstPaise = worstNotePaise(now, rate.paisePerUsd);
    const noteId = randomUUID();
    const mime = input.mime as VoiceMime;
    const box = input.box as VoiceBox;
    const factKey = input.factKey ?? null;
    try {
      return await prisma.$transaction(async (tx) => {
        await lockShop(tx, caller.orgId);
        // Another note still able to answer in this box is waited for, never doubled (Q16).
        const linkedSince = new Date(now.getTime() - VOICE_LINK_SECONDS * 1000);
        if ((await voiceNoteRepository.inFlight(caller.productId, box, factKey, linkedSince, tx)) > 0) {
          throw new ConflictError("Your last note is still being written out.");
        }
        await assertWithin(tx, { orgId: caller.orgId, kind: SPEND_KIND.WRITING, worstPaise, now });
        const reserved = await writingRepository.reserve(
          {
            idempotencyKey: voiceIdempotencyKey(noteId),
            purpose: VOICE_TRANSCRIBE_PURPOSE,
            orgId: caller.orgId,
            subjectKey: voiceSubjectKey(noteId),
            attempt: 1,
            modelId: VOICE_MODEL_ID,
            tier: WRITING_TIER.STANDARD,
            promptVersion: VOICE_PROMPT_VERSION,
            reservedPaise: worstPaise,
            rateDay: rate.day,
          },
          tx,
        );
        await voiceNoteRepository.create({ id: noteId, orgId: caller.orgId, userId: caller.userId, productId: caller.productId, box, factKey, mime, durationMs: input.durationMs, writingId: reserved.row.id }, tx);
        // Signing is local, so a failure here rolls the reservation back with it.
        const uploadUrl = await presignVoiceUpload(voiceKeyFor(noteId), mime);
        return { noteId, uploadUrl, contentType: mime, expiresInSeconds: VOICE_LINK_SECONDS, maxBytes: VOICE_MAX_BYTES };
      });
    } catch (error) {
      if (error instanceof SpendRefused) {
        const off = error.reason === "PLATFORM_OFF";
        throw refused(off ? VOICE_REFUSAL.FEATURE_OFF : VOICE_REFUSAL.PAUSED, off ? "Voice notes are off right now. You can still type." : "Voice notes are paused for now. You can still type.");
      }
      throw error;
    }
  },

  /**
   * The device says the bytes are up. The object's own size and type are read: past 3 MB or another type it is deleted and the
   * note ends, its reservation released; otherwise the note is queued and its job enqueued in the same transaction. Core, not
   * a paid route: it finishes what `create` paid for (D5).
   */
  async uploaded(caller: VoiceCaller, noteId: string): Promise<VoiceNoteDTO> {
    const row = await noteOf(caller, noteId);
    // A second call (a retry after a lost answer) finds it moved and reports where it is.
    if (row.state !== VOICE_STATE.WAITING_UPLOAD) return dto(row);
    const key = voiceKeyFor(row.id);
    const head = await headVoice(key);
    if (!head) throw new ConflictError("The recording hasn't arrived yet.");
    const sameType = head.contentType.split(";")[0]!.trim().toLowerCase() === row.mime;
    const failure: VoiceFailure | null = head.contentLength > VOICE_MAX_BYTES || !sameType ? VOICE_FAILURE.TOO_LARGE : head.contentLength <= 0 ? VOICE_FAILURE.NOTHING_HEARD : null;
    const scope = scopeOf(caller, row.id);
    if (failure) {
      await deleteVoice(key);
      await prisma.$transaction(async (tx) => {
        if (await voiceNoteRepository.failFinal(scope, failure, tx)) await release(row, failure, tx);
      });
      return dto(await noteOf(caller, noteId));
    }
    await prisma.$transaction(async (tx) => {
      if (await voiceNoteRepository.queue(scope, tx)) await enqueue(tx, voiceTranscribeSpec, { orgId: row.orgId, productId: row.productId, noteId: row.id });
    });
    return dto(await noteOf(caller, noteId));
  },

  /** A note's state only, never its words (D6). */
  async state(caller: VoiceCaller, noteId: string): Promise<VoiceNoteDTO> {
    return dto(await noteOf(caller, noteId));
  },

  /** A box's notes written out and not yet received, for whoever opens the product next, on any device (Q17). */
  async undelivered(caller: VoiceCaller, box: VoiceBox, factKey: string | null): Promise<VoiceNoteDTO[]> {
    await owned(caller);
    return (await voiceNoteRepository.undelivered(caller.orgId, caller.productId, box, factKey)).map(dto);
  },

  /**
   * The words, to the first device that asks (D6). The note is read as this shop's first, so another shop's reads as not found;
   * a note not written out yet is a conflict; the device that lost the race gets `delivered: false`. The ledger's stored reply
   * goes with the words, so what was said is kept nowhere.
   */
  async delivered(caller: VoiceCaller, noteId: string): Promise<VoiceDeliveryDTO> {
    const row = await noteOf(caller, noteId);
    if (row.state !== VOICE_STATE.DONE) throw new ConflictError("That note isn't written out yet.");
    const words = await voiceNoteRepository.deliver(scopeOf(caller, row.id));
    if (!words) return { delivered: false, text: null, numbers: [], partial: false, contactHeard: false };
    if (words.writingId) await writingRepository.clearReply(words.writingId);
    return { delivered: true, text: words.text, numbers: words.numbers, partial: words.partial, contactHeard: words.contactHeard };
  },
};
