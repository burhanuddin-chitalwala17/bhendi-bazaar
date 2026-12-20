import { z } from "zod";

import { listingAnswerFields } from "./product.schema";

/**
 * `POST …/sell-places/preview`: the device's unsaved values, read through the same fill a save uses (sale-preview D1, Q12).
 * Only what the places are judged on; no price, stock or org, and a blank category has nothing to say yet.
 */
export const sellPlacesPreviewSchema = z
  .object({
    categoryId: z.string().trim().max(64).default(""),
    kind: listingAnswerFields.kind,
    familyId: listingAnswerFields.familyId,
    brandId: listingAnswerFields.brandId,
    facts: listingAnswerFields.facts,
    description: z.string().max(20_000).optional(),
    photos: z.array(z.string().trim().min(1).max(2048)).max(30).optional(),
  })
  .strict();

export type SellPlacesPreviewBody = z.infer<typeof sellPlacesPreviewSchema>;
