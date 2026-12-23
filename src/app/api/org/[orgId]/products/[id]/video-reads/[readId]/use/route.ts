/**
 * POST /api/org/[orgId]/products/[id]/video-reads/[readId]/use — Use this video: the ticked frames join the product, the read's suggestion
 * lands when nothing changed, and nothing is charged (video-input D6, D7). Finishes what the read paid for, so it is core.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { videoReadIdSchema, videoReadUseSchema } from "@/lib/validation/schemas/video-read.schema";
import { videoAskService } from "@server/listing/assist/video-ask.service";

export const POST = withOrg<{ orgId: string; id: string; readId: string }>(async (request, scope, params) => {
  const readId = videoReadIdSchema.parse(params.readId);
  const body = videoReadUseSchema.parse(await request.json());
  return NextResponse.json(await videoAskService.use({ orgId: scope.orgId, userId: scope.userId, productId: params.id }, readId, body, { userId: scope.userId, team: false }));
});
