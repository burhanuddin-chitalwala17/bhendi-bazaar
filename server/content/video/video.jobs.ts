import { registerJob } from "@server/shared/jobs/jobs.registry";
import { videoReadSpec } from "@server/shared/jobs/video-read.job";
import { videoRunService } from "@server/content/video/video-run.service";

/** Reads one video: claim with a lease, one call, the words and frames written, the video deleted (video-input D4). Only the worker imports this file. */
export const videoReadJob = registerJob({
  ...videoReadSpec,
  handler: async ({ jobId, payload, finalAttempt }) => {
    const outcome = await videoRunService.run(payload, finalAttempt === true);
    console.log(`[jobs] content.video-read ${jobId}: ${JSON.stringify({ org: payload.orgId, read: payload.readId, outcome })}`);
  },
});
