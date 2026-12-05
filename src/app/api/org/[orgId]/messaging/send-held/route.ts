/** POST /api/org/[orgId]/messaging/send-held — release held sends, oldest first, through every check (D4, spec A3). */
import { NextResponse } from "next/server";

import { withOrg } from "@/lib/org-auth";
import { messagingPageService } from "@server/campaigns/messaging-page.service";
import { whatsAppSendService } from "@server/campaigns/whatsapp-send.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const POST = withOrg<{ orgId: string }>(
  async (_request, scope) => {
    const result = await whatsAppSendService.sendHeld(scope.orgId, scope.userId);
    return NextResponse.json({ result, page: await messagingPageService.page(scope.orgId) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
