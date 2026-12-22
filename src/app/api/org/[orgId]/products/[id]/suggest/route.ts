/**
 * POST /api/org/[orgId]/products/[id]/suggest — ask for a name, description, key features and category from the
 * product's own photos and the shop's notes (ai-listing-assist D16). The request names no photo; a seen `askId` replays.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { suggestRequestSchema } from "@/lib/validation/schemas/assist.schema";
import { assistService } from "@server/listing/assist/assist.service";

export const POST = withOrg<{ orgId: string; id: string }>(
  async (request, scope, params) => {
    const arrivedAt = Date.now();
    const body = suggestRequestSchema.parse(await request.json());
    return NextResponse.json(await assistService.suggest({ orgId: scope.orgId, productId: params.id, askId: body.askId, notes: body.notes, readId: body.readId, arrivedAt, signal: request.signal, actor: { userId: scope.userId, team: false } }));
  },
  { feature: FEATURE.AI_LISTING },
);
