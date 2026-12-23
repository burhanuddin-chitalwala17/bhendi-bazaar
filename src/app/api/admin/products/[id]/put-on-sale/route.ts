/**
 * POST /api/admin/products/[id]/put-on-sale — the team puts a shop's draft on sale, with the reason the shop will
 * read; the history records it like a team edit (listing-drafts D12, A9). The marketplaces are kept as the shop's own
 * route keeps them (sale-preview D2).
 */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { teamPutOnSaleSchema } from "@/lib/validation/schemas/put-on-sale.schema";
import { productTeamService } from "@server/catalog/product-team.service";
import { sellPlacesService } from "@server/channels/sell-places.service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id } = await params;
    const { channels, ...body } = teamPutOnSaleSchema.parse(await request.json());
    const [kept] = channels.length > 0 ? await sellPlacesService.keep(await productTeamService.shopOf(id), [id], channels) : [null];
    const result = await productTeamService.putOnSale(id, { ...body, startListings: kept?.kept }, adminId);
    const answer = result.status === "onSale" && kept ? { ...result, channels: { kept: kept.kept, dropped: kept.dropped } } : result;
    return NextResponse.json(answer, { status: result.status === "missing" ? 422 : 200 });
  } catch (error) {
    return toErrorResponse(error, "Couldn't put it on sale just now. The draft is saved. Try again.");
  }
}
