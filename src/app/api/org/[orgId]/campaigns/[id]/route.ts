/**
 * PATCH /api/org/[orgId]/campaigns/[id] - the whole draft replaced at the version seen, until it starts; stale is 409
 * (whatsapp-campaigns Q13). A field left out takes its empty value, as the editor always sends every field.
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { campaignEditSchema } from "@/lib/validation/schemas/campaign.schema";
import { campaignService } from "@server/campaigns/campaign.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

type Params = { orgId: string; id: string };

export const PATCH = withOrg<Params>(
  async (request, scope, params) => {
    const { version, ...input } = campaignEditSchema.parse(await request.json());
    return NextResponse.json({ campaign: await campaignService.edit(scope.orgId, params.id, version, input) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
