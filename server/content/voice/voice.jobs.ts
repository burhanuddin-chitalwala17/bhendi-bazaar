import { registerJob } from "@server/shared/jobs/jobs.registry";
import { registerSchedule } from "@server/shared/jobs/jobs.schedule";
import { voiceTranscribeSpec } from "@server/shared/jobs/voice-transcribe.job";
import { privateMediaPurgeSpec, PRIVATE_MEDIA_PURGE_INTERVAL_SECONDS } from "@server/shared/jobs/private-media-purge.job";
import { voiceRunService } from "@server/content/voice/voice-run.service";

/** Writes one note out: claim with a lease, call, write the words, delete the recording (voice-input D4). Only the worker imports this file. */
export const voiceTranscribeJob = registerJob({
  ...voiceTranscribeSpec,
  handler: async ({ jobId, payload, finalAttempt }) => {
    const outcome = await voiceRunService.run(payload, finalAttempt === true);
    console.log(`[jobs] content.voice-transcribe ${jobId}: ${JSON.stringify({ org: payload.orgId, note: payload.noteId, outcome })}`);
  },
});

/** The daily clean-up of the private store and the notes' words (voice-input D6). */
export const privateMediaPurgeJob = registerJob({
  ...privateMediaPurgeSpec,
  handler: async ({ jobId }) => {
    const counts = await voiceRunService.purge(new Date());
    console.log(`[jobs] content.private-media-purge ${jobId}: ${JSON.stringify(counts)}`);
  },
});

// The fifth schedule: JOBS_MAX_SCHEDULES is five with it (voice-input D6).
registerSchedule(privateMediaPurgeJob, {}, PRIVATE_MEDIA_PURGE_INTERVAL_SECONDS);
