/**
 * POST /api/org/[orgId]/channels/whatsapp/catalogue/sync - "Sync now"
 *
 * Queues a sync of the shop's live catalogue; one waiting per number a minute, however often it is
 * tapped (whatsapp-catalogue D7).
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@/components/subscriptions/features";
import { whatsappCatalogueView } from "@server/channels/whatsapp-catalogue/catalogue-view.service";

export const POST = withOrg<{ orgId: string }>(async (_request, scope) => {
  return NextResponse.json(await whatsappCatalogueView.syncNow(scope.orgId));
}, { feature: FEATURE.SOCIAL_SELLING });
