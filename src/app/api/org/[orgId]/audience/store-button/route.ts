/** PUT /api/org/[orgId]/audience/store-button - the Grow card's switch for "Get offers on WhatsApp" (audience Q40). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { storeButtonSchema } from "@/lib/validation/schemas/audience-store-button.schema";
import { offersButtonService } from "@server/catalog/offers-button.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const PUT = withOrg<{ orgId: string }>(
  async (request, scope) => {
    const { on } = storeButtonSchema.parse(await request.json());
    return NextResponse.json({ on: await offersButtonService.set(scope.orgId, scope.userId, on) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
