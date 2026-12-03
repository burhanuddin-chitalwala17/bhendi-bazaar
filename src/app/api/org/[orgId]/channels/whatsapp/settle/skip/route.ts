/**
 * POST /api/org/[orgId]/channels/whatsapp/settle/skip - Skip on the card when the WhatsApp catalogue could
 * not be read (whatsapp-catalogue-import D6): our products go to WhatsApp as usual; a second tap does nothing.
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@/components/subscriptions/features";
import { whatsappSettle } from "@server/channels/whatsapp-catalogue/settle-done.service";

export const POST = withOrg<{ orgId: string }>(async (_request, scope) => {
  return NextResponse.json({ result: await whatsappSettle.skip(scope.orgId) });
}, { feature: FEATURE.SOCIAL_SELLING });
