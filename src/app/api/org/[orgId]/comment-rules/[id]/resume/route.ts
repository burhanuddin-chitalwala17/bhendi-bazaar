/** POST /api/org/[orgId]/comment-rules/[id]/resume - Resume a comment-to-DM rule at the version the shop saw; 409 when stale (comment-automations D5). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { commentRuleService } from "@server/automations/comment-rule.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { commentRulePauseSchema } from "@/lib/validation/schemas/comment-rule.schema";

export const POST = withOrg<{ orgId: string; id: string }>(
  async (request, scope, params) => {
    const { version } = commentRulePauseSchema.parse(await request.json());
    return NextResponse.json({ rule: await commentRuleService.setPaused(scope.orgId, params.id, version, false) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
