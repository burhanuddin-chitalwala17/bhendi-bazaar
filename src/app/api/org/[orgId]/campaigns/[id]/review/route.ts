/** POST /api/org/[orgId]/campaigns/[id]/review - who gets it, who is skipped and why, and the cost; writes nothing (R2, D2). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { campaignService } from "@server/campaigns/campaign.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

type Params = { orgId: string; id: string };

export const POST = withOrg<Params>(
  async (_request, scope, params) => NextResponse.json({ review: await campaignService.review(scope.orgId, params.id) }),
  { feature: FEATURE.SOCIAL_SELLING },
);
