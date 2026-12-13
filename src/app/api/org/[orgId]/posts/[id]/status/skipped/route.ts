/** POST /api/org/[orgId]/posts/[id]/status/skipped - Mark as skipped → Skipped (whatsapp-status-kit D4); 409 unless the Status is Ready. */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { statusHandoffService } from "@server/social/status-handoff.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const POST = withOrg<{ orgId: string; id: string }>(
  async (_request, scope, params) => {
    return NextResponse.json({ status: await statusHandoffService.markSkipped(scope.orgId, scope.userId, params.id) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
