/** POST /api/admin/products/[id]/video-reads/[readId]/parts — the team's twin of the shop's (video-input D10). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { productTeamService } from "@server/catalog/product-team.service";
import { videoPartsSchema, videoReadIdSchema } from "@/lib/validation/schemas/video-read.schema";
import { videoReadService } from "@server/content/video/video-read.service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; readId: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id, readId } = await params;
    const read = videoReadIdSchema.parse(readId);
    const body = videoPartsSchema.parse(await request.json());
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await videoReadService.parts({ orgId, userId: adminId, productId: id }, read, body));
  } catch (error) {
    return toErrorResponse(error, "Couldn't send your video.");
  }
}
