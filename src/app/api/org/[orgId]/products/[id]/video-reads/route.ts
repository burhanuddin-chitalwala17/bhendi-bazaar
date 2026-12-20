/**
 * POST /api/org/[orgId]/products/[id]/video-reads — count, reserve and start a video's upload (video-input D3, D8).
 * GET  /api/org/[orgId]/products/[id]/video-reads?latest — the product's newest read and, once done, what was found (D5).
 * Only the create is the AI listing feature: the rest finish what it paid for.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { videoReadCreateSchema } from "@/lib/validation/schemas/video-read.schema";
import { videoAskService } from "@server/listing/assist/video-ask.service";
import { videoReadService } from "@server/content/video/video-read.service";

type Params = { orgId: string; id: string };

export const POST = withOrg<Params>(
  async (request, scope, params) => {
    const body = videoReadCreateSchema.parse(await request.json());
    return NextResponse.json(await videoAskService.create({ orgId: scope.orgId, userId: scope.userId, productId: params.id }, body), { status: 201 });
  },
  { feature: FEATURE.AI_LISTING },
);

export const GET = withOrg<Params>(async (_request, scope, params) => {
  return NextResponse.json(await videoReadService.latest({ orgId: scope.orgId, userId: scope.userId, productId: params.id }));
});
