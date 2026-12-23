/** POST /api/admin/products/[id]/video-reads/[readId]/use — the team's twin of the shop's Use this video (video-input D10). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { productTeamService } from "@server/catalog/product-team.service";
import { videoReadIdSchema, videoReadUseSchema } from "@/lib/validation/schemas/video-read.schema";
import { videoAskService } from "@server/listing/assist/video-ask.service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; readId: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id, readId } = await params;
    const read = videoReadIdSchema.parse(readId);
    const body = videoReadUseSchema.parse(await request.json());
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await videoAskService.use({ orgId, userId: adminId, productId: id }, read, body, { userId: adminId, team: true }));
  } catch (error) {
    return toErrorResponse(error, "Couldn't use your video.");
  }
}
