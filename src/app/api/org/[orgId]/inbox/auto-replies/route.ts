/** GET, PATCH /api/org/[orgId]/inbox/auto-replies - The Auto-replies tab; save automatic replies at the version the shop saw; 409 when stale (enquiry-autoreplies D1). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { autoReplySettingsSchema } from "@/lib/validation/schemas/auto-replies.schema";
import { autoReplyService } from "@server/automations/auto-reply.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const GET = withOrg(
  async (_request, scope) => NextResponse.json({ tab: await autoReplyService.tab(scope.orgId) }),
  { feature: FEATURE.SOCIAL_SELLING },
);

export const PATCH = withOrg(
  async (request, scope) => {
    const change = autoReplySettingsSchema.parse(await request.json());
    await autoReplyService.save(scope.orgId, scope.userId, change);
    return NextResponse.json({ tab: await autoReplyService.tab(scope.orgId) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
