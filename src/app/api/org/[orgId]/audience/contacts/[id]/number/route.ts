/** POST /api/org/[orgId]/audience/contacts/[id]/number - a contact's full number, its view recorded (audience A5, Q19). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { audienceView } from "@server/audience/audience-view.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

// POST, not GET: each Show is a recorded act, never a cacheable or prefetchable read.
export const POST = withOrg<{ orgId: string; id: string }>(
  async (_request, scope, params) => NextResponse.json({ phone: await audienceView.revealNumber(scope.orgId, scope.userId, params.id) }),
  { feature: FEATURE.SOCIAL_SELLING },
);
