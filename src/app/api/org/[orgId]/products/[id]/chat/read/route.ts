/**
 * POST /api/org/[orgId]/products/[id]/chat/read — one typed message read as an answer, a field, numbers, off topic or nothing,
 * to be shown back and confirmed; nothing is saved here (listing-chat D4). AI listing: the one chat route that calls a model.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { chatReadSchema } from "@/lib/validation/schemas/chat.schema";
import { chatReadService } from "@server/listing/chat/chat-read";

export const POST = withOrg<{ orgId: string; id: string }>(
  async (request, scope, params) => {
    const body = chatReadSchema.parse(await request.json());
    return NextResponse.json(await chatReadService.read(scope.orgId, params.id, { ...body, factKey: body.factKey ?? null }, { userId: scope.userId }, request.signal));
  },
  { feature: FEATURE.AI_LISTING },
);
