/** PUT /api/org/[orgId]/comment-rules/shop-wide - Save the shop-wide comment-to-DM rule from Auto-replies; 409 when stale (comment-automations R2, Q22, Q24). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { commentRuleService } from "@server/automations/comment-rule.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { shopWideRuleSaveSchema } from "@/lib/validation/schemas/comment-rule.schema";

export const PUT = withOrg<{ orgId: string }>(
  async (request, scope) => {
    const input = shopWideRuleSaveSchema.parse(await request.json());
    return NextResponse.json({ rule: await commentRuleService.saveShopWide(scope.orgId, input) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
