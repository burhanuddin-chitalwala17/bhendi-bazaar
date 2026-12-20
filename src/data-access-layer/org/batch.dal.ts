import { batchService } from "@server/listing/bulk/batch.service";
import type { ListingBatchDTO } from "@server/listing/bulk/batch.types";

/** The shop's open batch for the photos page, read on the server (bulk-photo-drop D13). A failed read opens the page empty: the device reads it again. */
export const batchDAL = {
  async open(orgId: string): Promise<ListingBatchDTO | null> {
    try {
      const reply = await batchService.current(orgId);
      return "batch" in reply ? reply.batch : null;
    } catch {
      return null;
    }
  },
};
