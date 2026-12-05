/** POST /api/org/[orgId]/campaigns/[id]/schedule - schedule for the draft's minute, at the version and count reviewed (R3, D3, Q3). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { campaignConfirmSchema } from "@/lib/validation/schemas/campaign.schema";
import { campaignService } from "@server/campaigns/campaign.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

type Params = { orgId: string; id: string };

export const POST = withOrg<Params>(
  async (request, scope, params) => {
    const input = campaignConfirmSchema.parse(await request.json());
    return NextResponse.json({ campaign: await campaignService.confirm(scope.orgId, params.id, scope.userId, { ...input, at: "scheduled" }) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
