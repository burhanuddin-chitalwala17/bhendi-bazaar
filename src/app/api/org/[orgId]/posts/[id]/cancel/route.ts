/** POST /api/org/[orgId]/posts/[id]/cancel - kept as cancelled, until its publish starts (R10). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { postService } from "@server/social/post.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const POST = withOrg<{ orgId: string; id: string }>(
  async (_request, scope, params) => {
    return NextResponse.json({ post: await postService.cancel(scope.orgId, scope.userId, params.id) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
