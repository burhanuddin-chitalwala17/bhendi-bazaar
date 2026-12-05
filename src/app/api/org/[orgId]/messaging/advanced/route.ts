/** PUT /api/org/[orgId]/messaging/advanced — how often, greeting delay, bot pause, alerts per product (R8, Q21). */
import { NextResponse } from "next/server";

import { withOrg } from "@/lib/org-auth";
import { messagingAdvancedSchema } from "@/lib/validation/schemas/messaging.schema";
import { messagingPageService } from "@server/campaigns/messaging-page.service";
import { messagingSettingsService } from "@server/campaigns/messaging-settings.service";

export const PUT = withOrg<{ orgId: string }>(async (request, scope) => {
  const { version, ...advanced } = messagingAdvancedSchema.parse(await request.json());
  await messagingSettingsService.setAdvanced(scope.orgId, scope.userId, advanced, version);
  return NextResponse.json(await messagingPageService.page(scope.orgId));
});
