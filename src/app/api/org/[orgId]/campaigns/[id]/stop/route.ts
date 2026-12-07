/** POST /api/org/[orgId]/campaigns/[id]/stop - Stop sending (R5, A3): the unsent are NOT_SENT, never charged. */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { campaignService } from "@server/campaigns/campaign.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

type Params = { orgId: string; id: string };

export const POST = withOrg<Params>(
  async (_request, scope, params) => NextResponse.json({ campaign: await campaignService.stop(scope.orgId, params.id, scope.userId) }),
  { feature: FEATURE.SOCIAL_SELLING },
);
