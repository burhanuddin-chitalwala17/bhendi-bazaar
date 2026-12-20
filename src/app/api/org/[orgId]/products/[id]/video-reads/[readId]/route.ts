/**
 * GET    /api/org/[orgId]/products/[id]/video-reads/[readId] — one read's state, and once done what was found (video-input D5).
 * DELETE …/[readId] — Cancel: only while it is still waiting for its upload; a racing `uploaded` wins (D3).
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { videoReadIdSchema } from "@/lib/validation/schemas/video-read.schema";
import { videoReadService } from "@server/content/video/video-read.service";

type Params = { orgId: string; id: string; readId: string };

export const GET = withOrg<Params>(async (_request, scope, params) => {
  const readId = videoReadIdSchema.parse(params.readId);
  return NextResponse.json(await videoReadService.read({ orgId: scope.orgId, userId: scope.userId, productId: params.id }, readId));
});

export const DELETE = withOrg<Params>(async (_request, scope, params) => {
  const readId = videoReadIdSchema.parse(params.readId);
  return NextResponse.json(await videoReadService.cancel({ orgId: scope.orgId, userId: scope.userId, productId: params.id }, readId));
});
