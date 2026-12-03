/** PUT /api/org/[orgId]/messaging/hours — the shop's hours (whatsapp-sending R8, parent Q112, Q21). */
import { NextResponse } from "next/server";

import { withOrg } from "@/lib/org-auth";
import { messagingHoursSchema } from "@/lib/validation/schemas/messaging.schema";
import { messagingPageService } from "@server/campaigns/messaging-page.service";
import { messagingSettingsService } from "@server/campaigns/messaging-settings.service";

export const PUT = withOrg<{ orgId: string }>(async (request, scope) => {
  const { hours, version } = messagingHoursSchema.parse(await request.json());
  await messagingSettingsService.setHours(scope.orgId, scope.userId, hours, version);
  return NextResponse.json(await messagingPageService.page(scope.orgId));
});
