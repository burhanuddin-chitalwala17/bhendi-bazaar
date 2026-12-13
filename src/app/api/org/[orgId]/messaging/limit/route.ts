/** PUT /api/org/[orgId]/messaging/limit — the monthly spending limit, or No limit (whatsapp-sending R2, R3, Q21). */
import { NextResponse } from "next/server";

import { withOrg } from "@/lib/org-auth";
import { messagingLimitSchema } from "@/lib/validation/schemas/messaging.schema";
import { messagingPageService } from "@server/campaigns/messaging-page.service";
import { messagingSettingsService } from "@server/campaigns/messaging-settings.service";

export const PUT = withOrg<{ orgId: string }>(async (request, scope) => {
  const { limitPaise, version } = messagingLimitSchema.parse(await request.json());
  await messagingSettingsService.setLimit(scope.orgId, scope.userId, limitPaise, version);
  return NextResponse.json(await messagingPageService.page(scope.orgId));
});
