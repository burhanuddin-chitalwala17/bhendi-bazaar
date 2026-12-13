/**
 * POST /api/org/[orgId]/channels/whatsapp/settle/done - "Update WhatsApp" on the Done sheet
 * (whatsapp-catalogue-import D4): hands the settled catalogue over once; a second tap does nothing.
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@/components/subscriptions/features";
import { whatsappSettle } from "@server/channels/whatsapp-catalogue/settle-done.service";

export const POST = withOrg<{ orgId: string }>(async (_request, scope) => {
  return NextResponse.json({ result: await whatsappSettle.done(scope.orgId) });
}, { feature: FEATURE.SOCIAL_SELLING });
