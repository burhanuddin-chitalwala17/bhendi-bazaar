/** POST /api/org/[orgId]/products/[id]/video-reads/[readId]/parts — links for the parts about to be sent, and the parts already received (video-input D3). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { videoPartsSchema, videoReadIdSchema } from "@/lib/validation/schemas/video-read.schema";
import { videoReadService } from "@server/content/video/video-read.service";

export const POST = withOrg<{ orgId: string; id: string; readId: string }>(async (request, scope, params) => {
  const readId = videoReadIdSchema.parse(params.readId);
  const body = videoPartsSchema.parse(await request.json());
  return NextResponse.json(await videoReadService.parts({ orgId: scope.orgId, userId: scope.userId, productId: params.id }, readId, body));
});
