/** POST /api/org/[orgId]/inbox/auto-replies/try - What the automatic replies would say, nothing sent (enquiry-autoreplies D8). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { autoReplyTrySchema } from "@/lib/validation/schemas/auto-replies.schema";
import { autoReplyService } from "@server/automations/auto-reply.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const POST = withOrg(
  async (request, scope) => {
    const input = autoReplyTrySchema.parse(await request.json());
    return NextResponse.json(await autoReplyService.tryIt(scope.orgId, input));
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
