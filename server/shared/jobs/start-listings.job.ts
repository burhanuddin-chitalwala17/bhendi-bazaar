import { z } from "zod";
import type { JobSpec } from "./jobs.types";

export const startListingsPayload = z.object({
  orgId: z.string().min(1),
  productId: z.string().min(1),
  // Names, not the marketplace set: shared imports no domain. The handler keeps only a marketplace it knows.
  channels: z.array(z.string().min(1)).min(1).max(8),
});
export type StartListingsPayload = z.infer<typeof startListingsPayload>;

/** A transient failure in one channel is retried whole: the handler is idempotent per channel (sale-preview D3, H2). */
export const START_LISTINGS_RETRY = { limit: 5, delaySeconds: 30 } as const;

/** Written by catalog's `putOnSale` in the sale's transaction so catalog never imports channels; the handler is in `channels.jobs.ts` (sale-preview D2, D3). */
export const startListingsSpec: JobSpec<StartListingsPayload> = {
  type: "channels.start-listings",
  schema: startListingsPayload,
  group: (payload) => payload.orgId,
  retry: START_LISTINGS_RETRY,
};
