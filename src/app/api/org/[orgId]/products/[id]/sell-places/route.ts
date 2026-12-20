/**
 * GET /api/org/[orgId]/products/[id]/sell-places — "Where it will sell" for the product as saved: Bhendi-Bazaar.Com, each
 * connected marketplace with its state, each feed, and how many fields are still marked as suggested (sale-preview D1).
 * Reads only: no marketplace is called and nothing is written.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { sellPlacesService } from "@server/channels/sell-places.service";

export const GET = withOrg<{ orgId: string; id: string }>(async (_request, scope, params) => {
  // The org is the verified membership's, and the service refuses a product of any other shop.
  return NextResponse.json(await sellPlacesService.forProduct(scope.orgId, params.id), { headers: { "Cache-Control": "no-store" } });
});
