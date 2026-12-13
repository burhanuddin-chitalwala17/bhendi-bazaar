/** What the bulk page reads (bulk-publish D1, D3): its counts and groups, and the run it shows. */

import { bulkPublishService } from "@server/channels/bulk-publish.service";
import { bulkRunService } from "@server/channels/bulk-run.service";
import type { BulkOverviewDTO, BulkRunDTO } from "@server/channels/bulk-publish.types";
import { isListingSource } from "@server/channels/channel-connection.types";

export const bulkPublishDAL = {
  /** Null for a channel with no bulk page, or one never connected. */
  async page(orgId: string, channel: string): Promise<{ overview: BulkOverviewDTO; run: BulkRunDTO | null } | null> {
    if (!isListingSource(channel)) return null;
    const [overview, run] = await Promise.all([bulkPublishService.overview(orgId, channel), bulkRunService.current(orgId, channel)]);
    return overview ? { overview, run } : null;
  },
};
