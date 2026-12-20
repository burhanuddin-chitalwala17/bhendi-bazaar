import { orgAddressService } from "@server/catalog/org.address.service";
import { batchService } from "@server/listing/bulk/batch.service";
import type { BatchLineDTO, ListingBatchDTO } from "@server/listing/bulk/batch.types";

export type { BatchLineDTO };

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

  /** The shop's active pickup places, for a stock count on a selection (B6 "Where are they kept?"). */
  async locations(orgId: string): Promise<Array<{ id: string; name: string }>> {
    try {
      return (await orgAddressService.listLocations(orgId)).filter((l) => l.isActive).map((l) => ({ id: l.id, name: l.name }));
    } catch {
      return [];
    }
  },

  /** B9's line for the Drafts tab and Home. A failed read shows no line: the page's own rows are the content. */
  async line(orgId: string): Promise<BatchLineDTO | null> {
    try {
      return await batchService.line(orgId);
    } catch {
      return null;
    }
  },
};
