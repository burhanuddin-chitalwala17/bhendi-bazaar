/** GET and DELETE /api/admin/products/[id]/video-reads/[readId] — the team's twins of the shop's read and Cancel (video-input D10). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { productTeamService } from "@server/catalog/product-team.service";
import { videoReadIdSchema } from "@/lib/validation/schemas/video-read.schema";
import { videoReadService } from "@server/content/video/video-read.service";

type Ctx = { params: Promise<{ id: string; readId: string }> };

async function caller({ params }: Ctx) {
  const adminId = await requirePlatformAdminId();
  const { id, readId } = await params;
  const read = videoReadIdSchema.parse(readId);
  return { who: { orgId: await productTeamService.shopOf(id), userId: adminId, productId: id }, read };
}

export async function GET(_request: NextRequest, ctx: Ctx) {
  try {
    const { who, read } = await caller(ctx);
    return NextResponse.json(await videoReadService.read(who, read));
  } catch (error) {
    return toErrorResponse(error, "Couldn't read your video.");
  }
}

export async function DELETE(_request: NextRequest, ctx: Ctx) {
  try {
    const { who, read } = await caller(ctx);
    return NextResponse.json(await videoReadService.cancel(who, read));
  } catch (error) {
    return toErrorResponse(error, "Couldn't cancel your video.");
  }
}
