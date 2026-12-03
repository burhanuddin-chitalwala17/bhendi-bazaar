import { z } from "zod";
import type { JobSpec } from "@server/shared/jobs/jobs.types";

export const campaignRunPayload = z.object({ orgId: z.string(), campaignId: z.string(), version: z.number().int() });
export type CampaignRunPayload = z.infer<typeof campaignRunPayload>;

/**
 * A confirmed campaign's run (whatsapp-campaigns D3, D4), enqueued in the transaction that confirmed it, now or at
 * its minute. It carries the version confirmed, so an edited or cancelled one ends (A-D10). Handler: unit 2.
 */
export const campaignRunSpec: JobSpec<CampaignRunPayload> = {
  type: "campaigns.run",
  schema: campaignRunPayload,
  group: (payload) => payload.orgId,
  // A worker that does not know the type yet keeps it until one that does is up.
  retry: { limit: 12, delaySeconds: 60 },
};
