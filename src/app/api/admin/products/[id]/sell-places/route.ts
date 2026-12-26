/** GET /api/admin/products/[id]/sell-places — the team's twin of "Where it will sell", for the product's own shop; reads only (sale-preview D1). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin, requirePlatformAdminId } from "@/lib/admin-auth";
import { teamAddSellPlacesSchema } from "@/lib/validation/schemas/sell-places.schema";
import { recordAdminActions } from "@server/shared/audit/audit.service";
import { PRODUCT_AUDIT_ACTION } from "@server/catalog/product-bulk.types";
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

/** POST — the team adds marketplaces to a shop's product on sale, as the shop's own route does; the entry names who and why, as every team action does (sale-preview D4, Q-reason). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id } = await params;
    const { channels, reason } = teamAddSellPlacesSchema.parse(await request.json());
    const orgId = await productTeamService.shopOf(id);
    const kept = await sellPlacesService.add(orgId, id, channels);
    await recordAdminActions(kept.kept.map((channel) => ({ adminId, action: PRODUCT_AUDIT_ACTION.SENT, resource: "Product", resourceId: id, metadata: { orgId, channel, reason } })));
    return NextResponse.json(kept);
  } catch (error) {
    return toErrorResponse(error, "Couldn't add the marketplace just now.");
  }
}
