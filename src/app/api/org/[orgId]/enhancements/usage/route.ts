/**
 * GET /api/org/[orgId]/enhancements/usage - where the shop stands, before any tap
 *
 * The improve dialog reads it on opening so a paused platform limit is said before a run is asked for
 * (ai-listing-assist ux.md W7). Calls no model and records nothing.
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@/components/subscriptions/features";
import { enhancementService } from "@server/content/enhancement.service";

export const GET = withOrg<{ orgId: string }>(async (_request, scope) => {
  return NextResponse.json({ usage: await enhancementService.usage(scope.orgId) });
}, { feature: FEATURE.IMAGE_ENHANCEMENT });
