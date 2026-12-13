/** POST /api/org/[orgId]/audience/first-offer - Send first offer: starts the run, up to 100 a day (audience R8, D5, A6). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { startFirstOfferSchema } from "@/lib/validation/schemas/audience-first-offer.schema";
import { firstOfferService } from "@server/audience/first-offer.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const POST = withOrg<{ orgId: string }>(
  async (request, scope) => {
    const input = startFirstOfferSchema.parse(await request.json());
    return NextResponse.json({ run: await firstOfferService.start(scope.orgId, scope.userId, input) }, { status: 201 });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
