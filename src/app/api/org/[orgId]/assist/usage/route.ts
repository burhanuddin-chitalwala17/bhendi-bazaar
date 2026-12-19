/**
 * GET /api/org/[orgId]/assist/usage — what is left of the shop's suggestions, and whether a tap would be refused now
 * (ai-listing-assist D16; W1's count line). Calls no model.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { assistService } from "@server/listing/assist/assist.service";

export const GET = withOrg<{ orgId: string }>(async (_request, scope) => NextResponse.json(await assistService.usage(scope.orgId)), { feature: FEATURE.AI_LISTING });
