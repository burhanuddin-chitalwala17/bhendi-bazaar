import { registerJob } from "@server/shared/jobs/jobs.registry";
import { registerSchedule } from "@server/shared/jobs/jobs.schedule";
import { voiceTranscribeSpec } from "@server/shared/jobs/voice-transcribe.job";
import { privateMediaPurgeSpec, PRIVATE_MEDIA_PURGE_INTERVAL_SECONDS } from "@server/shared/jobs/private-media-purge.job";
import { voiceRunService } from "@server/content/voice/voice-run.service";
import { videoRunService } from "@server/content/video/video-run.service";

/** Writes one note out: claim with a lease, call, write the words, delete the recording (voice-input D4). Only the worker imports this file. */
export const voiceTranscribeJob = registerJob({
  ...voiceTranscribeSpec,
  handler: async ({ jobId, payload, finalAttempt }) => {
    const outcome = await voiceRunService.run(payload, finalAttempt === true);
    console.log(`[jobs] content.voice-transcribe ${jobId}: ${JSON.stringify({ org: payload.orgId, note: payload.noteId, outcome })}`);
  },
});

/** The daily clean-up of the private store: the notes' words (voice-input D6) and the videos' (video-input D9). The two halves are isolated: one failing does not hold back the other. */
export const privateMediaPurgeJob = registerJob({
  ...privateMediaPurgeSpec,
  handler: async ({ jobId }) => {
    const now = new Date();
    const failures: unknown[] = [];
    const counts: Record<string, Record<string, number> | null> = { voice: null, video: null };
    const halves = { voice: () => voiceRunService.purge(now), video: () => videoRunService.purge(now) };
    for (const name of ["voice", "video"] as const) {
      try {
        counts[name] = await halves[name]();
      } catch (error) {
        failures.push(error);
      }
    }
    console.log(`[jobs] content.private-media-purge ${jobId}: ${JSON.stringify(counts)}`);
    if (failures.length > 0) throw failures[0];
  },
});

// The fifth schedule: JOBS_MAX_SCHEDULES is five with it (voice-input D6).
registerSchedule(privateMediaPurgeJob, {}, PRIVATE_MEDIA_PURGE_INTERVAL_SECONDS);
