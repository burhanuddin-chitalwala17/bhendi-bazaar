/** GET /api/org/[orgId]/notifications/alerts/activity?alert= — one row's activity sheet (demand-alerts ux journey 2). */
import { NextResponse } from "next/server";
import { OrgRole } from "@prisma/client";

import { withOrg } from "@/lib/org-auth";
import { alertActivityQuerySchema } from "@/lib/validation/schemas/notifications.schema";
import { SHOP_OWNER_ONLY } from "@server/catalog/shop-details.types";
import { alertsCardService } from "@server/notifications/alerts-card.service";
import { ForbiddenError } from "@server/shared/domain-error";

// The card is the owner's (it spends the shop's WhatsApp money), so its activity is too.
export const GET = withOrg<{ orgId: string }>(async (request, scope) => {
  if (scope.role !== OrgRole.OWNER) throw new ForbiddenError(SHOP_OWNER_ONLY);
  const { alert } = alertActivityQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  return NextResponse.json(await alertsCardService.activity(scope.orgId, alert), { headers: { "Cache-Control": "no-store" } });
});
