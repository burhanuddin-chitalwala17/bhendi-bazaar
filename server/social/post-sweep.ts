import { enqueueLater, type EnqueueTx } from "@server/shared/jobs/jobs.enqueue";
import { postSweepSpec } from "@server/shared/jobs/social-posts.job";
import { POST_SWEEP_AFTER_SECONDS } from "./post.types";

/**
 * The sweep that follows a post's time (Q17): one slot per post, in the transaction that schedules or releases
 * it, so a lost due job is asked again within minutes rather than at the next daily sweep.
 */
export async function sweepAfter(tx: EnqueueTx, postId: string, at: Date, now: Date): Promise<void> {
  const afterSeconds = Math.max(0, Math.round((at.getTime() - now.getTime()) / 1000)) + POST_SWEEP_AFTER_SECONDS;
  await enqueueLater(tx, postSweepSpec, {}, { afterSeconds, onePerSeconds: POST_SWEEP_AFTER_SECONDS, slot: postId });
}
