/**
 * POST /api/admin/orgs/[id]/media/video-status — the team's product editor asking how a shop's
 * hosted videos are doing, for rows that are not saved yet (product-form D12).
 */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { videoStatusService } from "@server/catalog/video-status.service";
import { videoStatusQuerySchema } from "@/lib/validation/schemas/media-library.schema";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePlatformAdmin();
    const { id: orgId } = await params;
    const { refs } = videoStatusQuerySchema.parse(await request.json());
    return NextResponse.json(await videoStatusService.statuses(orgId, refs));
  } catch (error) {
    return toErrorResponse(error, "Could not read the videos' status");
  }
}
