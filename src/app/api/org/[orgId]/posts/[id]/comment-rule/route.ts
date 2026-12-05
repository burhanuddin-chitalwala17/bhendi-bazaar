/** PUT /api/org/[orgId]/posts/[id]/comment-rule - Save the post's comment-to-DM from the composer panel or the post's section; 409 when stale (comment-automations R1, Q21). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { commentRuleService } from "@server/automations/comment-rule.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { commentRuleSaveSchema } from "@/lib/validation/schemas/comment-rule.schema";

export const PUT = withOrg<{ orgId: string; id: string }>(
  async (request, scope, params) => {
    const input = commentRuleSaveSchema.parse(await request.json());
    return NextResponse.json({ rule: await commentRuleService.saveForPost(scope.orgId, params.id, input) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
