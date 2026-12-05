/** GET /api/org/[orgId]/inbox/counts - the menu's count and each tab's (inbox-core R4, D4) */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { inboxRead } from "@server/inbox/inbox-read.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const GET = withOrg(async (_request, scope) => {
  return NextResponse.json(await inboxRead.counts(scope.orgId));
}, { feature: FEATURE.SOCIAL_SELLING });
