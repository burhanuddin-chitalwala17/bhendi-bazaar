import { z } from "zod";
import type { JobSpec } from "@server/shared/jobs/jobs.types";
import { POST_PUBLISH_ATTEMPTS_MAX } from "./post.types";

const payload = z.object({ postId: z.string().min(1), orgId: z.string().min(1), version: z.number().int().min(0) });
export type PublishDuePayload = z.infer<typeof payload>;

/**
 * A post's due job (D4, A-D10): enqueued at its time with the version it was scheduled at, so an edit
 * or a cancel leaves it a no-op. A temporary failure throws for the queue's retries: about 5, 10 and
 * 20 minutes apart, three over about half an hour (R8). The handler is in social.jobs.ts.
 */
export const publishDueSpec: JobSpec<PublishDuePayload> = {
  type: "social.publish-due",
  schema: payload,
  group: (p) => p.orgId,
  // One retry per try after the first, so the queue never gives up before a destination's tries are spent.
  retry: { limit: POST_PUBLISH_ATTEMPTS_MAX - 1, delaySeconds: 300 },
};
