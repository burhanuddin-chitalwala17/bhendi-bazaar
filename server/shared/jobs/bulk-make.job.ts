import { z } from "zod";
import type { JobSpec } from "./jobs.types";
import { BULK_JOB_PRIORITY } from "./bulk-sort.job";

export const bulkMakePayload = z.object({ orgId: z.string(), batchId: z.string() });
export type BulkMakePayload = z.infer<typeof bulkMakePayload>;

/**
 * "Make this batch's drafts" (bulk-photo-drop D5): enqueued in the transaction that moves the batch to `MAKING`, grouped
 * by shop, below every other job. The handler is in `server/listing/listing.jobs.ts`.
 */
export const bulkMakeSpec: JobSpec<BulkMakePayload> = {
  type: "listing.bulk-make",
  schema: bulkMakePayload,
  group: (payload) => payload.orgId,
  priority: () => BULK_JOB_PRIORITY,
  retry: { limit: 2, delaySeconds: 60 },
};
