import { z } from "zod";

import {
  POST_CAPTION_STORED_MAX,
  POST_DESTINATION_KINDS,
  POST_MEDIA_MAX,
  POST_PRODUCTS_MAX,
  POST_RELEASE_MAX,
} from "@server/social/post.types";

const id = z.string().min(1).max(64);
const distinct = <T>(list: T[]) => new Set(list).size === list.length;

/**
 * A draft as the composer holds it (post-composer D1, D3). A draft may be over Instagram's caption
 * limits (spec R4); only schedule refuses. Create and save take the same fields; save adds the version.
 */
export const postDraftSchema = z.object({
  caption: z.string().max(POST_CAPTION_STORED_MAX).default(""),
  mediaIds: z.array(id).max(POST_MEDIA_MAX).refine(distinct, "Each picture once.").default([]),
  productIds: z.array(id).max(POST_PRODUCTS_MAX, "Up to 10 products.").refine(distinct, "Each product once.").default([]),
  destinations: z.array(z.enum(POST_DESTINATION_KINDS)).refine(distinct, "Each place once.").default([]),
});
export type PostDraftInput = z.infer<typeof postDraftSchema>;

export const postDraftSaveSchema = postDraftSchema.extend({
  version: z.number().int().min(0),
});
export type PostDraftSaveInput = z.infer<typeof postDraftSaveSchema>;

/**
 * Schedule (D3, decisions Q16): the whole post as the composer holds it, its version, and when — a
 * minute in IST ("2026-11-28T18:00"), or null for now. Editing a scheduled post is scheduling it again.
 */
export const postScheduleSchema = postDraftSaveSchema.extend({
  at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a time.").nullable(),
});
export type PostScheduleInput = z.infer<typeof postScheduleSchema>;

/**
 * Post now or a time for posts waiting under Saved, held for a price or late (D5, D6, D8): the destinations
 * picked, singly or in the SelectionBar, and when — an IST minute or null for now. `asIs` is "Publish as is".
 */
export const postReleaseSchema = z.object({
  destinationIds: z.array(id).min(1, "Pick a post.").max(POST_RELEASE_MAX).refine(distinct, "Each post once."),
  at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a time.").nullable().default(null),
  asIs: z.boolean().default(false),
});
export type PostReleaseInput = z.infer<typeof postReleaseSchema>;
