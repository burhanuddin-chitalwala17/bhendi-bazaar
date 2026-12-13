/**
 * POST /api/org/[orgId]/channels/whatsapp/connection/check - "Check now"
 *
 * One read of the number's health, recorded as Last checked; within a minute of the last check it
 * answers from that one (connect-whatsapp ux.md "Stale", D5).
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@/components/subscriptions/features";
import { whatsappConnection } from "@server/channels/whatsapp-connection.service";

export const POST = withOrg<{ orgId: string }>(async (_request, scope) => {
  return NextResponse.json({ result: await whatsappConnection.check(scope.orgId) });
}, { feature: FEATURE.SOCIAL_SELLING });
