import { registerJob } from "@server/shared/jobs/jobs.registry";
import { connectionReadySpec, postSweepSpec } from "@server/shared/jobs/social-posts.job";
import { publishDueSpec } from "./post-publish.job";
import { postPublishService } from "./post-publish.service";
import { postReleaseService } from "./post-release.service";

/** Social's job handlers; only the worker imports this file. */

export const publishDueJob = registerJob({
  ...publishDueSpec,
  handler: async ({ jobId, payload }) => {
    const result = await postPublishService.publishDue(payload.postId, payload.version);
    console.log(`[jobs] social.publish-due ${jobId}: ${JSON.stringify(result)}`);
  },
});

/** A platform connected (Q14): the shop's posts waiting for it are offered, never published (D5, Q13). */
export const connectionReadyJob = registerJob({
  ...connectionReadySpec,
  handler: async ({ jobId, payload }) => {
    const offered = await postReleaseService.offer(payload.orgId);
    console.log(`[jobs] social.connection-ready ${jobId}: ${JSON.stringify({ platform: payload.platform, offered })}`);
  },
});

/** The post sweep (Q17): lost due jobs asked again; the due job holds a late one (D8). */
export const postSweepJob = registerJob({
  ...postSweepSpec,
  handler: async ({ jobId }) => {
    console.log(`[jobs] social.post-sweep ${jobId}: ${JSON.stringify(await postPublishService.sweep())}`);
  },
});
