/** POST /api/admin/products/[id]/video-reads/[readId]/retry — the team's twin of the shop's Try again; it counts against the product's own shop and honours its switch (video-input D10). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { productTeamService } from "@server/catalog/product-team.service";
import { videoReadIdSchema, videoReadRetrySchema } from "@/lib/validation/schemas/video-read.schema";
import { videoAskService } from "@server/listing/assist/video-ask.service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; readId: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id, readId } = await params;
    const read = videoReadIdSchema.parse(readId);
    videoReadRetrySchema.parse(await request.json().catch(() => ({})));
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await videoAskService.retry({ orgId, userId: adminId, productId: id }, read));
  } catch (error) {
    return toErrorResponse(error, "Couldn't try your video again.");
  }
}
