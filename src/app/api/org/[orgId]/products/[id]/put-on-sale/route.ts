/**
 * POST /api/org/[orgId]/products/[id]/put-on-sale — the draft goes on sale if it holds the minimum, else `422`
 * with what is missing (listing-drafts D12). The version is the device's claim, compared under the draft's lock.
 * The marketplaces ticked are kept here, where channels and catalog may both be called (sale-preview D2): only a hard
 * reason drops one, and the start of each rides the sale's own transaction.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { productsService } from "@server/catalog/admin.product.service";
import { sellPlacesService } from "@server/channels/sell-places.service";
import { putOnSaleSchema } from "@/lib/validation/schemas/put-on-sale.schema";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const { channels, ...body } = putOnSaleSchema.parse(await request.json());
  const [kept] = channels.length > 0 ? await sellPlacesService.keep(scope.orgId, [params.id], channels) : [null];
  const result = await productsService.putOnSale(params.id, scope.orgId, { ...body, startListings: kept?.kept }, { userId: scope.userId, team: false });
  const answer = result.status === "onSale" && kept ? { ...result, channels: { kept: kept.kept, dropped: kept.dropped } } : result;
  return NextResponse.json(answer, { status: result.status === "missing" ? 422 : 200 });
});
