/** GET /api/org/[orgId]/posts/[id]/comment-activity - the post's Comment-to-DM: rule, counts, recent matches (comment-automations D5); null without a rule. */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { commentActivityRead } from "@server/automations/comment-activity.read";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const GET = withOrg<{ orgId: string; id: string }>(
  async (_request, scope, params) => {
    return NextResponse.json({ activity: await commentActivityRead.forPost(scope.orgId, params.id) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
