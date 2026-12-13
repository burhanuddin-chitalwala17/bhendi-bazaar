/** POST /api/org/[orgId]/campaigns/[id]/cancel - Cancel before it starts, or when it waits late (Q13). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { campaignService } from "@server/campaigns/campaign.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

type Params = { orgId: string; id: string };

export const POST = withOrg<Params>(
  async (_request, scope, params) => NextResponse.json({ campaign: await campaignService.cancel(scope.orgId, params.id, scope.userId) }),
  { feature: FEATURE.SOCIAL_SELLING },
);
