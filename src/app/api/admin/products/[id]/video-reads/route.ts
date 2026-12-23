/**
 * POST /api/admin/products/[id]/video-reads and GET …?latest — the team's twins of the shop's, counted against the product's own
 * shop and honouring its switch (video-input D10; ai-listing-assist Q37).
 */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { productTeamService } from "@server/catalog/product-team.service";
import { videoReadCreateSchema } from "@/lib/validation/schemas/video-read.schema";
import { videoAskService } from "@server/listing/assist/video-ask.service";
import { videoReadService } from "@server/content/video/video-read.service";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id } = await params;
    const body = videoReadCreateSchema.parse(await request.json());
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await videoAskService.create({ orgId, userId: adminId, productId: id }, body), { status: 201 });
  } catch (error) {
    return toErrorResponse(error, "Couldn't start your video.");
  }
}

export async function GET(_request: NextRequest, { params }: Ctx) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id } = await params;
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await videoReadService.latest({ orgId, userId: adminId, productId: id }));
  } catch (error) {
    return toErrorResponse(error, "Couldn't read your video.");
  }
}
