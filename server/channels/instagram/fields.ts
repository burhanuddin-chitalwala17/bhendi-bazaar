import { z } from "zod";
import { IG_FEED_ASPECT } from "./media-out";
import { IG_CAROUSEL_MAX, IG_COLLABORATORS_MAX } from "./containers";
import { IG_PUBLISH_COPY } from "./publish-copy";

/** An Instagram username as typed, with or without its @ (Instagram's own rule: 30 of letters, digits, `.`, `_`). */
const HANDLE = z.string().trim().regex(/^@?[A-Za-z0-9._]{1,30}$/);
const SHARE = z.number().min(0).max(1);

/**
 * The plug's own fields on a destination (instagram-publishing D5), checked at schedule and again at
 * publish. Every key defaults, so a destination nobody opened "More for Instagram" on is valid.
 */
export const instagramFieldsSchema = z
  .object({
    aspect: z.enum([IG_FEED_ASPECT.SQUARE, IG_FEED_ASPECT.PORTRAIT]).default(IG_FEED_ASPECT.SQUARE),
    userTags: z
      .array(z.object({ image: z.number().int().min(0).max(IG_CAROUSEL_MAX - 1), handle: HANDLE, x: SHARE, y: SHARE }).strict())
      .max(20)
      .default([]),
    collaborators: z.array(HANDLE).max(IG_COLLABORATORS_MAX, IG_PUBLISH_COPY.collaborators).default([]),
    locationId: z.string().regex(/^\d{1,30}$/).nullable().default(null),
  })
  .strict();
export type InstagramFields = z.infer<typeof instagramFieldsSchema>;
