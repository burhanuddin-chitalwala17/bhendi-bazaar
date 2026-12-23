import { z } from "zod";
import type { JobSpec } from "./jobs.types";

export const videoReadPayload = z.object({ orgId: z.string(), productId: z.string(), readId: z.string() });
export type VideoReadPayload = z.infer<typeof videoReadPayload>;

/** Below a voice note's (-5), which someone waits at the box for, and above bulk's batches (-10) (video-input D4). */
export const VIDEO_JOB_PRIORITY = -7;

/**
 * "Read this video" (video-input D4): enqueued in the transaction that moves the read to `QUEUED`, grouped by shop. Its handler is
 * the next unit's (`server/content/video/video.jobs.ts`).
 */
export const videoReadSpec: JobSpec<VideoReadPayload> = {
  type: "content.video-read",
  schema: videoReadPayload,
  group: (payload) => payload.orgId,
  priority: () => VIDEO_JOB_PRIORITY,
  retry: { limit: 3, delaySeconds: 30 },
};
