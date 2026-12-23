import { registerJob } from "@server/shared/jobs/jobs.registry";
import { completenessSpec } from "@server/shared/jobs/completeness.job";
import { bulkSortSpec } from "@server/shared/jobs/bulk-sort.job";
import { bulkMakeSpec } from "@server/shared/jobs/bulk-make.job";
import { bulkSuggestSpec } from "@server/shared/jobs/bulk-suggest.job";

import { completenessService } from "./completeness.service";
import { sortService } from "./bulk/sort.service";
import { makeService } from "./bulk/make.service";
import { suggestService } from "./bulk/suggest.service";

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

/** Makes a batch's drafts, a transaction per group, skipping any already made (bulk-photo-drop D5). */
export const bulkMakeJob = registerJob({
  ...bulkMakeSpec,
  handler: async ({ jobId, payload, finalAttempt }) => {
    await makeService.run(payload.orgId, payload.batchId, finalAttempt);
    console.log(`[jobs] listing.bulk-make ${jobId}: ${JSON.stringify({ org: payload.orgId, batch: payload.batchId })}`);
  },
});

/** Writes one batch draft's suggestion with the single ask's core, paying once on a redelivery (bulk-photo-drop D5, H2). */
export const bulkSuggestJob = registerJob({
  ...bulkSuggestSpec,
  handler: async ({ jobId, payload, finalAttempt }) => {
    await suggestService.run(payload.orgId, payload.batchId, payload.groupId, finalAttempt);
    console.log(`[jobs] listing.bulk-suggest ${jobId}: ${JSON.stringify({ org: payload.orgId, batch: payload.batchId, group: payload.groupId })}`);
  },
});
