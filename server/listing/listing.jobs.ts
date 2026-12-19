import { registerJob } from "@server/shared/jobs/jobs.registry";
import { completenessSpec } from "@server/shared/jobs/completeness.job";
import { bulkSortSpec } from "@server/shared/jobs/bulk-sort.job";

import { completenessService } from "./completeness.service";
import { sortService } from "./bulk/sort.service";

/** Recomputes completeness for some or all of a shop's products (listing-model/dynamic-form D3). */
export const completenessJob = registerJob({
  ...completenessSpec,
  handler: async ({ jobId, payload }) => {
    const count = await completenessService.refresh(payload.orgId, payload.productIds);
    console.log(`[jobs] listing.refresh-completeness ${jobId}: ${JSON.stringify({ org: payload.orgId, products: count })}`);
  },
});


/** Sorts one batch's photos into products: claim, call, write, never holding a transaction across the call (bulk-photo-drop D3). */
export const bulkSortJob = registerJob({
  ...bulkSortSpec,
  handler: async ({ jobId, payload, finalAttempt }) => {
    await sortService.run(payload.orgId, payload.batchId, finalAttempt);
    console.log(`[jobs] listing.bulk-sort ${jobId}: ${JSON.stringify({ org: payload.orgId, batch: payload.batchId })}`);
  },
});
