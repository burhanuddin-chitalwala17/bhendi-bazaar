/**
 * GET /api/org/[orgId]/products/[id]/sell-places/refusal?channel= — what the marketplace turned the listing down for, each issue with the
 * fact that answers it, for the chat's card (sale-preview D6). An issue with no fact opens the listing screen. Reads only.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@/components/subscriptions/features";
import { refusalQuerySchema } from "@/lib/validation/schemas/sell-places.schema";
import { sellPlacesService } from "@server/channels/sell-places.service";

// Reading a refusal asks the Channels plan as the listing screen does, so the paid feature gates it.
export const GET = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const { channel } = refusalQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  return NextResponse.json({ refusal: await sellPlacesService.refusal(scope.orgId, params.id, channel) }, { headers: { "Cache-Control": "no-store" } });
}, { feature: FEATURE.CHANNELS });
