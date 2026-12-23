import { z } from "zod";
import type { JobSpec } from "./jobs.types";
import { BULK_JOB_PRIORITY } from "./bulk-sort.job";

export const bulkSuggestPayload = z.object({ orgId: z.string(), batchId: z.string(), groupId: z.string() });
export type BulkSuggestPayload = z.infer<typeof bulkSuggestPayload>;

/**
 * "Write this draft's suggestion" (bulk-photo-drop D5): enqueued in the transaction that makes the draft, one per draft,
 * grouped by shop so two run at a time, below every other job.
 */
export const bulkSuggestSpec: JobSpec<BulkSuggestPayload> = {
  type: "listing.bulk-suggest",
  schema: bulkSuggestPayload,
  group: (payload) => payload.orgId,
  priority: () => BULK_JOB_PRIORITY,
  retry: { limit: 2, delaySeconds: 60 },
};
