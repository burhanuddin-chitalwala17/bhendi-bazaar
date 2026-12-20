import { z } from "zod";
import { VIDEO_CONTENT_TYPES, VIDEO_LIMITS } from "@server/catalog/video";
import { VIDEO_MAX_PARTS } from "@server/content/video/video.constants";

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
