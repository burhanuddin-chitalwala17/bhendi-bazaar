/** POST /api/org/[orgId]/listing-batches/[id]/put-on-sale — Put on sale for each ticked product on its own; one's failure never undoes another's (bulk-photo-drop D9, Q16). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { saleService } from "@server/listing/bulk/sale.service";
import { batchPutOnSaleSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const body = batchPutOnSaleSchema.parse(await request.json());
  return NextResponse.json(await saleService.putOnSale(scope.orgId, scope.userId, params.id, body.products, body.activeSeconds));
});
