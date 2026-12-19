import { z } from "zod";
import type { JobSpec } from "./jobs.types";

export const privateMediaPurgePayload = z.object({});
export type PrivateMediaPurgePayload = z.infer<typeof privateMediaPurgePayload>;

/** Once a day: the floor is an hour, and nothing here is urgent (voice-input D6). */
export const PRIVATE_MEDIA_PURGE_INTERVAL_SECONDS = 86_400;

/**
 * "Clear what outlived its use in the private store" (voice-input D6): stale reservations released, recordings and words
 * past their time removed. Video-input adds its own prefixes to the same run. The handler is in `server/content/voice/voice.jobs.ts`.
 */
export const privateMediaPurgeSpec: JobSpec<PrivateMediaPurgePayload> = {
  type: "content.private-media-purge",
  schema: privateMediaPurgePayload,
};
