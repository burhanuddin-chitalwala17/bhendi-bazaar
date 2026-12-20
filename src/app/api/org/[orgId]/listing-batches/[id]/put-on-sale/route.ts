/**
 * POST /api/org/[orgId]/listing-batches/[id]/put-on-sale — Put on sale for each ticked product on its own; one's failure never undoes another's (bulk-photo-drop D9, Q16).
 * The marketplaces left ticked in B7 are kept here, where channels and listing may both be called (sale-preview D5): each product
 * carries those that are ready for it, and listing hands catalog only that list. A marketplace read that fails never stops the sale.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { sellPlacesService } from "@server/channels/sell-places.service";
import { saleService } from "@server/listing/bulk/sale.service";
import { batchPutOnSaleSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const body = batchPutOnSaleSchema.parse(await request.json());
  const kept = new Map<string, { kept: string[]; dropped: Array<{ channel: string; reason: string }> }>();
  let channelsFailed = false;
  if (body.channels.length > 0) {
    try {
      for (const row of await sellPlacesService.keepReady(scope.orgId, body.products.map((p) => p.productId), body.channels)) kept.set(row.productId, row);
    } catch (error) {
      // The batch's own check refuses a product that is not this batch's; a failed read here only means no marketplace is started.
      console.error(`[listing] bulk put on sale could not read the marketplaces: ${error instanceof Error ? error.name : "error"}`);
      channelsFailed = true;
    }
  }
  const result = await saleService.putOnSale(scope.orgId, scope.userId, params.id, body.products, body.activeSeconds, kept);
  return NextResponse.json(channelsFailed ? { ...result, channelsFailed } : result);
});
