/** GET /api/org/[orgId]/channels/instagram/places?q= - the composer's Location search (instagram-publishing D5). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { limitShop } from "@/lib/rate-limit";
import { RATE_LIMIT_POLICY } from "@/lib/rate-limit/policies";
import { instagramPlaceSearch } from "@server/channels/instagram-places.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { instagramPlaceQuerySchema } from "@/lib/validation/schemas/instagram-places.schema";

export const GET = withOrg<{ orgId: string }>(
  async (request, scope) => {
    // Typed as the shop searches, and every call spends the app's Meta quota: bounded per shop (TRD Gates touched).
    const limited = await limitShop("GET /api/org/[orgId]/channels/instagram/places", scope.orgId, RATE_LIMIT_POLICY.ACCOUNT);
    if (limited) return limited;
    const { q } = instagramPlaceQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    return NextResponse.json({ places: await instagramPlaceSearch().search(scope.orgId, q) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
