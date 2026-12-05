/** GET /api/org/[orgId]/campaigns/products?q=&page= - the editor's product search over the live WhatsApp catalogue (whatsapp-campaigns Q24). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { campaignProductSearchSchema } from "@/lib/validation/schemas/campaign.schema";
import { campaignService } from "@server/campaigns/campaign.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const GET = withOrg<{ orgId: string }>(
  async (request, scope) => {
    const { q, page } = campaignProductSearchSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    return NextResponse.json(await campaignService.searchProducts(scope.orgId, q, page));
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
