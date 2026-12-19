import { z } from "zod";
import type { JobSpec } from "./jobs.types";

export const voiceTranscribePayload = z.object({ orgId: z.string(), productId: z.string(), noteId: z.string() });
export type VoiceTranscribePayload = z.infer<typeof voiceTranscribePayload>;

/** Above bulk's batches (-10) and below payments' (the queue's default, 0): a seller is waiting at the box, but not ahead of money (voice-input D4). */
export const VOICE_JOB_PRIORITY = -5;

/**
 * "Write out this note" (voice-input D4): enqueued in the transaction that moves the note to `QUEUED`, grouped by shop. The
 * handler arrives with the transcription unit; until then a queued note waits and the lifecycle rule on the bucket is its backstop.
 */
export const voiceTranscribeSpec: JobSpec<VoiceTranscribePayload> = {
  type: "content.voice-transcribe",
  schema: voiceTranscribePayload,
  group: (payload) => payload.orgId,
  priority: () => VOICE_JOB_PRIORITY,
  retry: { limit: 3, delaySeconds: 20 },
};
