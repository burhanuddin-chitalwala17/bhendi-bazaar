import { WritingState } from "@prisma/client";
import { writingRepository } from "@server/content/writing.repository";
import { writingPort } from "@server/content/writing/port";
import { voiceTranscribePrompt } from "@server/content/writing/prompts";
import { WRITING_PURPOSE, VOICE_HEARD, WritingFailure } from "@server/content/writing/writing.types";
import { deleteVoice, headVoice, readVoice } from "@server/content/voice/voice-object-store";
import { voiceNoteRepository, type Scope } from "@server/content/voice/voice-note.repository";
import {
  VOICE_FAILURE,
  VOICE_LINK_SECONDS,
  VOICE_MIME,
  VOICE_MODEL_ID,
  VOICE_STATE,
  voiceKeyFor,
  voiceSubjectKey,
  type VoiceFailure,
} from "@server/content/voice/voice.types";
import type { VoiceTranscribePayload } from "@server/shared/jobs/voice-transcribe.job";

/**
 * Writing a note out and clearing what outlived it (voice-input D4, D6). The note was checked and reserved at create, so the
 * job never asks the guard again: a feature switched off meanwhile lets it finish and the words land (ux.md V3 Refused).
 */

/** How long a claim holds a note before a redelivery may take it over (D4). */
export const VOICE_LEASE_MS = 5 * 60_000;
/** A `WRITING` note this long past its lease is moved to a passing failure by the purge (D6). */
export const VOICE_STUCK_MS = 60 * 60_000;
/** Words nobody received are dropped after a week (Q17); a note's row after 30 days (D6). */
export const VOICE_WORDS_DAYS = 7;
export const VOICE_ROW_DAYS = 30;
/** The bucket's own lifecycle rule removes any object after a day; a note still queued past it can no longer be read. */
const VOICE_OBJECT_DAYS = 1;
const DAY_MS = 86_400_000;

/** Gemini's audio guide names `audio/m4a`, not `audio/mp4`; a WebM or Ogg note goes as it is (D4). */
export const modelMimeFor = (mime: string) => (mime === VOICE_MIME.MP4 ? "audio/m4a" : mime);

/** The most a call may wait for: a standard call under the port's own deadline, so a stuck one ends inside the lease. */
const CALL_SIGNAL_MS = 90_000;

async function removeRecording(key: string): Promise<void> {
  // A recording that stays is swept by the purge and the bucket's lifecycle rule; the note's own outcome does not wait on it.
  await deleteVoice(key).catch((error: unknown) => console.error(`[voice] could not delete ${key}: ${error instanceof Error ? error.message : String(error)}`));
}

export const voiceRunService = {
  /** Returns what became of the note, for the job's log line. */
  async run(payload: VoiceTranscribePayload, finalAttempt: boolean): Promise<string> {
    const scope: Scope = { id: payload.noteId, orgId: payload.orgId, productId: payload.productId };
    const claim = await voiceNoteRepository.claim(scope, new Date(), VOICE_LEASE_MS);
    if (!claim) return "not claimable";
    const note = await voiceNoteRepository.forJob(scope);
    if (!note) return "gone";
    const key = voiceKeyFor(note.id);
    const end = async (state: typeof VOICE_STATE.FAILED_PASSING | typeof VOICE_STATE.FAILED_FINAL, failure: VoiceFailure): Promise<string> => {
      // A worker that lost its lease leaves the recording and the row to the one that took the note.
      if (!(await voiceNoteRepository.failWriting(scope, claim, state, failure))) return "lease lost";
      await removeRecording(key);
      return `${state} ${failure}`;
    };
    try {
      const bytes = await readVoice(key);
      const prepared = await writingPort.prepare({
        purpose: WRITING_PURPOSE.VOICE_TRANSCRIBE,
        orgId: note.orgId,
        subjectKey: voiceSubjectKey(note.id),
        attempt: 1,
        input: { notes: "", categories: [] },
        imageAssetIds: [],
        audio: { bytes, mimeType: modelMimeFor(note.mime) },
        // The note id and object key, never the audio: the row was reserved at create, before any audio existed (D4).
        keyInputs: [note.id, key],
      });
      // `reserve` finds the row create made (same key) and returns it; it makes none.
      const reserved = await writingPort.reserve(prepared);
      const result = await writingPort.runVoiceTranscribe(prepared, reserved, AbortSignal.timeout(CALL_SIGNAL_MS));
      // A reply of the wrong shape is settled DROPPED and empty: that is a failure to write out, not a silent note.
      if ((await writingRepository.findById(result.writingId))?.state === WritingState.DROPPED) return await end(VOICE_STATE.FAILED_PASSING, VOICE_FAILURE.UNAVAILABLE);
      const heard = result.reply;
      if (heard.heard === VOICE_HEARD.NOTHING || heard.heard === VOICE_HEARD.NOISE || (heard.text ?? "").trim() === "") {
        const failure = heard.heard === VOICE_HEARD.NOISE ? VOICE_FAILURE.TOO_NOISY : VOICE_FAILURE.NOTHING_HEARD;
        const ended = await end(VOICE_STATE.FAILED_FINAL, failure);
        // Nothing was said, so there is nothing to keep: the ledger's reply goes too.
        if (ended !== "lease lost") await writingRepository.clearReply(result.writingId);
        return ended;
      }
      const written = await voiceNoteRepository.writtenOut(scope, claim, {
        text: heard.text,
        numbers: heard.numbers,
        partial: heard.heard === VOICE_HEARD.PARTIAL,
        contactHeard: heard.contactHeard,
      });
      // A lost lease means another worker has the note; the recording is theirs to delete.
      if (!written) return "lease lost";
      await removeRecording(key);
      return "DONE";
    } catch (error) {
      // A call that ended the ledger row (unavailable, refused, malformed, uncertain) cannot be called again under its key: the
      // phone's own copy is the retry, as a new note (Q14, Q16).
      if (error instanceof WritingFailure) {
        // Refused before the call (no model, no rate): the row is still RESERVED, and a note that ended must not hold the money. No-op once settled.
        if (note.writingId) await writingRepository.release(note.writingId, VOICE_MODEL_ID, `the call did not happen: ${error.detail}`.slice(0, 200));
        return await end(VOICE_STATE.FAILED_PASSING, VOICE_FAILURE.UNAVAILABLE);
      }
      if (!finalAttempt) {
        // Nothing was sent that cannot be sent again: free the claim so the queue's retry takes it at once.
        await voiceNoteRepository.requeue(scope, claim);
        throw error;
      }
      if (note.writingId) await writingRepository.release(note.writingId, VOICE_MODEL_ID, "the job's last attempt failed");
      return await end(VOICE_STATE.FAILED_PASSING, VOICE_FAILURE.UNAVAILABLE);
    }
  },

  /**
   * The daily clean-up (D5, D6, Q17). Each step is its own, so one that fails does not hold back the rest; counts are for the log.
   */
  async purge(now: Date): Promise<Record<string, number>> {
    const counts = { waitingReleased: 0, stuckEnded: 0, recordingsDeleted: 0, wordsCleared: 0, rowsDeleted: 0 };
    const spent = new Date(now.getTime() - VOICE_LINK_SECONDS * 1000);
    const workingBefore = new Date(now.getTime() - VOICE_LEASE_MS - VOICE_STUCK_MS);
    const failures: unknown[] = [];
    const step = async (name: string, work: () => Promise<void>) => {
      try {
        await work();
      } catch (error) {
        console.error(`[voice] purge step ${name} failed: ${error instanceof Error ? error.message : String(error)}`);
        failures.push(error);
      }
    };

    await step("waiting", async () => {
      for (const note of await voiceNoteRepository.staleWaiting(spent)) {
        // The row goes first: if the device's `uploaded` won the race the note is queued and its audio must stay.
        const released = await voiceNoteRepository.dropWaiting(note.id, (writingId, tx) => writingRepository.release(writingId, VOICE_MODEL_ID, "the recording never arrived", tx));
        if (!released) continue;
        await removeRecording(voiceKeyFor(note.id));
        counts.waitingReleased += 1;
      }
    });

    await step("stuck", async () => {
      for (const note of await voiceNoteRepository.staleActive(workingBefore, new Date(now.getTime() - VOICE_OBJECT_DAYS * DAY_MS))) {
        const ended = await voiceNoteRepository.endStale(note.id, note.state, workingBefore, (writingId, tx) => writingRepository.release(writingId, VOICE_MODEL_ID, "the note was never written out", tx));
        if (!ended) continue;
        await removeRecording(voiceKeyFor(note.id));
        counts.stuckEnded += 1;
      }
    });

    // A signed link reused after the note moved on could put a recording back; the window is the bucket's own day plus one.
    await step("recordings", async () => {
      for (const id of await voiceNoteRepository.objectsToDelete(new Date(now.getTime() - 2 * DAY_MS), spent)) {
        if (await headVoice(voiceKeyFor(id))) {
          await removeRecording(voiceKeyFor(id));
          counts.recordingsDeleted += 1;
        }
      }
    });

    await step("words", async () => {
      counts.wordsCleared = await voiceNoteRepository.clearWords(new Date(now.getTime() - VOICE_WORDS_DAYS * DAY_MS), now);
    });
    await step("rows", async () => {
      counts.rowsDeleted = await voiceNoteRepository.deleteOlderThan(new Date(now.getTime() - VOICE_ROW_DAYS * DAY_MS));
    });
    if (failures.length > 0) throw failures[0];
    return counts;
  },
};
