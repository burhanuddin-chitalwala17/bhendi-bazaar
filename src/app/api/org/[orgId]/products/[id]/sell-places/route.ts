/**
 * GET /api/org/[orgId]/products/[id]/sell-places — "Where it will sell" for the product as saved: Bhendi-Bazaar.Com, each
 * connected marketplace with its state, each feed, and how many fields are still marked as suggested (sale-preview D1).
 * Reads only: no marketplace is called and nothing is written.
 * POST — add marketplaces to a product on sale: kept as at Put on sale, then its listing is started by the same job (sale-preview D4).
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@/components/subscriptions/features";
import { addSellPlacesSchema } from "@/lib/validation/schemas/sell-places.schema";
import { sellPlacesService } from "@server/channels/sell-places.service";

export const GET = withOrg<{ orgId: string; id: string }>(async (_request, scope, params) => {
  // The org is the verified membership's, and the service refuses a product of any other shop.
  return NextResponse.json(await sellPlacesService.forProduct(scope.orgId, params.id), { headers: { "Cache-Control": "no-store" } });
});

// Only a marketplace is added here, so the paid feature gates it (the read above stays free, Q3).
export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const { channels } = addSellPlacesSchema.parse(await request.json());
  return NextResponse.json(await sellPlacesService.add(scope.orgId, params.id, channels));
}, { feature: FEATURE.CHANNELS });
