import { z } from "zod";

import { MARKETPLACE_CHANNELS } from "@server/channels/channel-connection.types";
import { listingAnswerFields, teamReasonField } from "./product.schema";

/** One marketplace, from the closed set: the one place a schema outside channels names it (sale-preview D5, D6). */
export const marketplaceField = z.enum(MARKETPLACE_CHANNELS);

/** The marketplaces ticked at Put on sale, none by default. */
export const marketplacesField = z.array(marketplaceField).max(MARKETPLACE_CHANNELS.length).default([]);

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

/** `POST …/sell-places`: marketplaces to add to a product already on sale (sale-preview D4). At least one; an unknown one is a 400. */
export const addSellPlacesSchema = z
  .object({ channels: z.array(z.enum(MARKETPLACE_CHANNELS)).min(1).max(MARKETPLACE_CHANNELS.length) })
  .strict();

/** The team's twin: the same body plus the reason the shop will read, like every other team action (sale-preview Q-reason). */
export const teamAddSellPlacesSchema = z
  .object({ channels: z.array(z.enum(MARKETPLACE_CHANNELS)).min(1).max(MARKETPLACE_CHANNELS.length), reason: teamReasonField })
  .strict();

export type AddSellPlacesBody = z.infer<typeof addSellPlacesSchema>;
export type TeamAddSellPlacesBody = z.infer<typeof teamAddSellPlacesSchema>;

/** `GET …/sell-places/refusal?channel=`: which marketplace's refusal to map to the chat's facts (sale-preview D6). */
export const refusalQuerySchema = z.object({ channel: z.enum(MARKETPLACE_CHANNELS) }).strict();
