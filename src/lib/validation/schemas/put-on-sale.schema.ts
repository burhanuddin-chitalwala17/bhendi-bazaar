import { z } from "zod";

import { MARKETPLACE_CHANNELS } from "@server/channels/channel-connection.types";
import { optionalNumber, rupeeAmount } from "./common.schemas";
import { teamReasonField } from "./product.schema";

/** Put on sale's own body, not the draft's which autosave shares: a save never carries channels (listing-drafts D12, sale-preview D2). */
const saleFields = {
  seenVersion: z.number().int().min(0),
  salePrice: optionalNumber(rupeeAmount("Sale price")),
  channels: z.array(z.enum(MARKETPLACE_CHANNELS)).max(MARKETPLACE_CHANNELS.length).default([]),
};

export const putOnSaleSchema = z.object(saleFields).strict();

/** The team's twin: the same body plus the reason the shop will read (product-form D11). */
export const teamPutOnSaleSchema = z.object({ ...saleFields, reason: teamReasonField }).strict();

export type PutOnSaleBody = z.infer<typeof putOnSaleSchema>;
