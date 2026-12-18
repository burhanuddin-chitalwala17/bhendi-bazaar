/**
 * POST /api/admin/products/[id]/put-on-sale — the team puts a shop's draft on sale, with the reason the shop will
 * read; the history records it like a team edit (listing-drafts D12, A9).
 */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { teamPutOnSaleSchema } from "@/lib/validation/schemas/product-draft.schema";
import { productTeamService } from "@server/catalog/product-team.service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id } = await params;
    const body = teamPutOnSaleSchema.parse(await request.json());
    const result = await productTeamService.putOnSale(id, body, adminId);
    return NextResponse.json(result, { status: result.status === "missing" ? 422 : 200 });
  } catch (error) {
    return toErrorResponse(error, "Couldn't put it on sale just now. The draft is saved. Try again.");
  }
}
