/** PUT /api/org/[orgId]/notifications/order-updates — the shop's "Order updates on WhatsApp" switch (order-updates R1, D2). */
import { NextResponse } from "next/server";
import { OrgRole } from "@prisma/client";

import { withOrg } from "@/lib/org-auth";
import { orderUpdatesSchema } from "@/lib/validation/schemas/notifications.schema";
import { orderUpdatesService } from "@server/campaigns/order-updates.service";
import { SHOP_OWNER_ONLY } from "@server/catalog/shop-details.types";
import { ForbiddenError } from "@server/shared/domain-error";

// The shop pays Meta for each message, so only its owner turns it on (spec Why).
export const PUT = withOrg<{ orgId: string }>(async (request, scope) => {
  if (scope.role !== OrgRole.OWNER) throw new ForbiddenError(SHOP_OWNER_ONLY);
  const { on } = orderUpdatesSchema.parse(await request.json());
  return NextResponse.json(await orderUpdatesService.set(scope.orgId, scope.userId, on));
});
