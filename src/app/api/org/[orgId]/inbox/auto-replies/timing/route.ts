/** PATCH /api/org/[orgId]/inbox/auto-replies/timing - The greeting's wait and the pause after a member replies, on Messaging settings (enquiry-autoreplies Q7). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { autoReplyTimingSchema } from "@/lib/validation/schemas/auto-replies.schema";
import { autoReplyService } from "@server/automations/auto-reply.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const PATCH = withOrg(
  async (request, scope) => {
    const change = autoReplyTimingSchema.parse(await request.json());
    return NextResponse.json({ tab: await autoReplyService.saveTiming(scope.orgId, scope.userId, change) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
