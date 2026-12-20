/** GET /api/admin/products/[id]/sell-places — the team's twin of "Where it will sell", for the product's own shop; reads only (sale-preview D1). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { productTeamService } from "@server/catalog/product-team.service";
import { sellPlacesService } from "@server/channels/sell-places.service";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePlatformAdmin();
    const { id } = await params;
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await sellPlacesService.forProduct(orgId, id), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error, "Couldn't check where this will sell just now.");
  }
}
