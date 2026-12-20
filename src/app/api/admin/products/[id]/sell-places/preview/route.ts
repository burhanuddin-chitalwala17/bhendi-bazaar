/** POST /api/admin/products/[id]/sell-places/preview — the team's twin of the preview read, with the form's unsaved values; writes nothing (sale-preview D1, Q12). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { DomainError } from "@server/shared/domain-error";
import { sellPlacesPreviewSchema } from "@/lib/validation/schemas/sell-places.schema";
import { productTeamService } from "@server/catalog/product-team.service";
import { sellPlacesService } from "@server/channels/sell-places.service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePlatformAdmin();
    const { id } = await params;
    const raw = await request.json().catch(() => {
      throw new DomainError("The request body is not valid JSON");
    });
    const body = sellPlacesPreviewSchema.parse(raw);
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await sellPlacesService.preview(orgId, id, body), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error, "Couldn't check where this will sell just now.");
  }
}
