/**
 * POST /api/org/[orgId]/products/[id]/video-reads/[readId]/retry — Try again after a read that failed passing: the money is reserved
 * again, the product is not counted again (video-input D8).
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { videoReadIdSchema, videoReadRetrySchema } from "@/lib/validation/schemas/video-read.schema";
import { videoAskService } from "@server/listing/assist/video-ask.service";

export const POST = withOrg<{ orgId: string; id: string; readId: string }>(
  async (request, scope, params) => {
    const readId = videoReadIdSchema.parse(params.readId);
    videoReadRetrySchema.parse(await request.json().catch(() => ({})));
    return NextResponse.json(await videoAskService.retry({ orgId: scope.orgId, userId: scope.userId, productId: params.id }, readId));
  },
  { feature: FEATURE.AI_LISTING },
);
