/** POST /api/org/[orgId]/campaigns - a new campaign draft (whatsapp-campaigns R1, D1). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { campaignDraftSchema } from "@/lib/validation/schemas/campaign.schema";
import { campaignService } from "@server/campaigns/campaign.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const POST = withOrg<{ orgId: string }>(
  async (request, scope) => {
    const input = campaignDraftSchema.parse(await request.json());
    return NextResponse.json({ campaign: await campaignService.create(scope.orgId, scope.userId, input) }, { status: 201 });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
