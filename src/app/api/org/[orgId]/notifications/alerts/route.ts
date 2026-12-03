/** PUT /api/org/[orgId]/notifications/alerts — one "Alerts to buyers" switch (demand-alerts R1, D4). */
import { NextResponse } from "next/server";
import { OrgRole } from "@prisma/client";

import { withOrg } from "@/lib/org-auth";
import { alertSwitchSchema } from "@/lib/validation/schemas/notifications.schema";
import { SHOP_OWNER_ONLY } from "@server/catalog/shop-details.types";
import { demandAlertsService } from "@server/notifications/demand-alerts.service";
import { ForbiddenError } from "@server/shared/domain-error";

// Alerts spend the shop's WhatsApp money, so only its owner switches them, as with order updates.
export const PUT = withOrg<{ orgId: string }>(async (request, scope) => {
  if (scope.role !== OrgRole.OWNER) throw new ForbiddenError(SHOP_OWNER_ONLY);
  const { alert, on } = alertSwitchSchema.parse(await request.json());
  return NextResponse.json(await demandAlertsService.setSwitch(scope.orgId, scope.userId, alert, on));
});
