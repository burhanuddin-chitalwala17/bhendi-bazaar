/** POST /api/org/[orgId]/campaigns/[id]/resume - Send now on a late campaign (ux.md journey 6, Q13). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { campaignService } from "@server/campaigns/campaign.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

type Params = { orgId: string; id: string };

export const POST = withOrg<Params>(
  async (_request, scope, params) => NextResponse.json({ campaign: await campaignService.sendLate(scope.orgId, params.id, scope.userId) }),
  { feature: FEATURE.SOCIAL_SELLING },
);
