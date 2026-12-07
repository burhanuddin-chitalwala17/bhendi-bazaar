/**
 * GET /api/org/[orgId]/inbox/messages/[id]/order - a buyer's cart as the order card: our prices today, stock (inbox-whatsapp D4).
 * POST - Send checkout link: the in-stock items as a link, sent as the member's held reply.
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { orderLinkSchema } from "@/lib/validation/schemas/inbox-reply.schema";
import { inboxOrders } from "@server/inbox/inbox-order.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const GET = withOrg<{ orgId: string; id: string }>(
  async (_request, scope, params) => NextResponse.json({ card: await inboxOrders.card(scope.orgId, params.id) }),
  { feature: FEATURE.SOCIAL_SELLING },
);

export const POST = withOrg<{ orgId: string; id: string }>(
  async (request, scope, params) => {
    const body = orderLinkSchema.parse(await request.json());
    const message = await inboxOrders.sendLink(scope.orgId, scope.userId, params.id, body.clientId);
    return NextResponse.json({ message }, { status: 201 });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
