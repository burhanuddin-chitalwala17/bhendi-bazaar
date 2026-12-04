import { z } from "zod";

import { CAMPAIGN_COPY, MAX_CAMPAIGN_PRODUCTS, MAX_PRODUCT_SEARCH_PAGE, MAX_RECIPIENTS } from "@server/campaigns/campaign.types";
import { TEMPLATE_BLANK } from "@server/campaigns/campaigns.types";


const blankKeys = Object.values(TEMPLATE_BLANK).map((b) => b.toLowerCase()) as [string, ...string[]];
const id = z.string().min(1).max(64);

/** A campaign draft (whatsapp-campaigns R1, Q1): everything but the name may wait (ux.md: Partial). Create and edit share it. */
export const campaignDraftSchema = z
  .object({
    name: z.string().trim().min(1, CAMPAIGN_COPY.nameRequired).max(80),
    templateId: id.nullable().default(null),
    values: z.record(z.enum(blankKeys), z.string().trim().max(200)).default({}),
    productIds: z.array(id).max(MAX_CAMPAIGN_PRODUCTS, CAMPAIGN_COPY.tooManyProducts).default([]),
    listId: id.nullable().default(null),
    scheduledAt: z.coerce.date().nullable().default(null),
  })
  .strict();
export type CampaignDraftBody = z.infer<typeof campaignDraftSchema>;

export const campaignEditSchema = campaignDraftSchema.extend({ version: z.number().int().min(1) }).strict();

/** Send now or schedule: the version reviewed and the count on the button (Q3). */
export const campaignConfirmSchema = z.object({ version: z.number().int().min(1), count: z.number().int().min(1).max(MAX_RECIPIENTS) }).strict();

/** The editor's product search (Q24): a name or SKU fragment and a page, from the query string. */
export const PRODUCT_SEARCH_MAX_LENGTH = 60;
export const campaignProductSearchSchema = z.strictObject({
  q: z.string().trim().min(1).max(PRODUCT_SEARCH_MAX_LENGTH),
  page: z.coerce.number().int().min(1).max(MAX_PRODUCT_SEARCH_PAGE).default(1),
});
