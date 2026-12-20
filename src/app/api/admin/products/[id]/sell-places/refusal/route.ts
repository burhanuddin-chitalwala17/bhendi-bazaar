/** GET /api/admin/products/[id]/sell-places/refusal?channel= — the team's twin of the refusal read, for the product's own shop (sale-preview D6). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { refusalQuerySchema } from "@/lib/validation/schemas/sell-places.schema";
import { productTeamService } from "@server/catalog/product-team.service";
import { sellPlacesService } from "@server/channels/sell-places.service";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePlatformAdmin();
    const { id } = await params;
    const { channel } = refusalQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json({ refusal: await sellPlacesService.refusal(orgId, id, channel) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error, "Couldn't read the marketplace's answer just now.");
  }
}
