/**
 * POST /api/org/[orgId]/products/[id]/put-on-sale — the draft goes on sale if it holds the minimum, else `422`
 * with what is missing (listing-drafts D12). The version is the device's claim, compared under the draft's lock.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { productsService } from "@server/catalog/admin.product.service";
import { putOnSaleSchema } from "@/lib/validation/schemas/product-draft.schema";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const body = putOnSaleSchema.parse(await request.json());
  const result = await productsService.putOnSale(params.id, scope.orgId, body, { userId: scope.userId, team: false });
  return NextResponse.json(result, { status: result.status === "missing" ? 422 : 200 });
});
