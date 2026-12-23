/**
 * GET /api/org/[orgId]/listing-batches/[id]/put-on-sale/preview?ids= — B7's counts per marketplace for the ticked products
 * (sale-preview D5): how many each would start, how many still need facts, how many it cannot take. Reads only: no marketplace
 * is called and nothing is written. Composed here because listing never imports channels.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { sellPlacesService } from "@server/channels/sell-places.service";
import { saleService } from "@server/listing/bulk/sale.service";
import { batchSalePreviewQuerySchema } from "@/lib/validation/schemas/listing-batch.schema";

export const GET = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const { ids } = batchSalePreviewQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  // Only this batch's own products are counted, so a product id of another batch or shop is refused whole, as every selection is.
  await saleService.assertSelection(scope.orgId, params.id, ids);
  return NextResponse.json(await sellPlacesService.bulkPreview(scope.orgId, ids), { headers: { "Cache-Control": "no-store" } });
});
