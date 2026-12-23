import { z } from "zod";
import { VIDEO_CONTENT_TYPES, VIDEO_LIMITS } from "@server/catalog/video";
import { VIDEO_MAX_FRAMES, VIDEO_MAX_PARTS } from "@server/content/video/video.constants";

/**
 * A video read's create and parts (video-input D3): the type, length and size as the device declares them, the device's id for the
 * tap, and whether the video is also shown to buyers. The server checks the size again against the parts it receives; nothing here
 * names a user, a shop or a product.
 */
export const videoReadCreateSchema = z
  .object({
    askId: z.string().uuid("Ask id must be a uuid"),
    mime: z.enum(VIDEO_CONTENT_TYPES),
    durationMs: z.number().int().min(1, "A video has no length").max(VIDEO_LIMITS.maxDurationMs, "A video is at most 90 seconds"),
    bytes: z.number().int().min(1, "A video has no size").max(VIDEO_LIMITS.maxUploadBytes, "A video is at most 200 MB"),
    showToBuyers: z.boolean().default(false),
  })
  .strict();

export type VideoReadCreateInput = z.input<typeof videoReadCreateSchema>;

/** Which parts to sign: numbered from 1, each once. */
export const videoPartsSchema = z
  .object({
    partNumbers: z.array(z.number().int().min(1).max(VIDEO_MAX_PARTS)).min(1).max(VIDEO_MAX_PARTS),
  })
  .strict()
  .refine((v) => new Set(v.partNumbers).size === v.partNumbers.length, { message: "Each part is asked for once", path: ["partNumbers"] });

export type VideoPartsInput = z.input<typeof videoPartsSchema>;

/** A read id is one we made: a uuid. */
export const videoReadIdSchema = z.string().uuid("Read id must be a uuid");

/**
 * Use this video (video-input D6): the frame numbers ticked, in the order ticked, the words as the shop corrected them (null when
 * the read heard none) and the notes typed since. It names no photo, asset or field: the frames are the read's own and the
 * suggestion is the read's stored one, so nothing here can name another shop's file.
 */
export const videoReadUseSchema = z
  .object({
    frames: z
      .array(z.number().int().min(1).max(VIDEO_MAX_FRAMES))
      .max(VIDEO_MAX_FRAMES)
      .refine((n) => new Set(n).size === n.length, { message: "Each frame is ticked once" })
      .default([]),
    text: z.string().max(2_000, "Keep the words shorter").nullish(),
    notes: z.string().trim().max(10_000, "Keep the notes shorter").default(""),
  })
  .strict();

export type VideoReadUseInput = z.input<typeof videoReadUseSchema>;

/** Try again (D8) names nothing: the read is the path's, and the paid feature is the route's (`withOrg`'s `feature`). */
export const videoReadRetrySchema = z.object({}).strict();
