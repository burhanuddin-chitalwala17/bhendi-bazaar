/** POST /api/org/[orgId]/products/[id]/video-reads/[readId]/uploaded — every part is up: check the size, complete the upload and queue the read (video-input D3). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { videoReadIdSchema } from "@/lib/validation/schemas/video-read.schema";
import { videoReadService } from "@server/content/video/video-read.service";

export const POST = withOrg<{ orgId: string; id: string; readId: string }>(async (_request, scope, params) => {
  const readId = videoReadIdSchema.parse(params.readId);
  return NextResponse.json(await videoReadService.uploaded({ orgId: scope.orgId, userId: scope.userId, productId: params.id }, readId));
});
