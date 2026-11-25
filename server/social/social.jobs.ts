import { registerJob } from "@server/shared/jobs/jobs.registry";
import { publishDueSpec } from "./post-publish.job";
import { postPublishService } from "./post-publish.service";

/** Social's job handlers; only the worker imports this file. */

export const publishDueJob = registerJob({
  ...publishDueSpec,
  handler: async ({ jobId, payload }) => {
    const result = await postPublishService.publishDue(payload.postId, payload.version);
    console.log(`[jobs] social.publish-due ${jobId}: ${JSON.stringify(result)}`);
  },
});
