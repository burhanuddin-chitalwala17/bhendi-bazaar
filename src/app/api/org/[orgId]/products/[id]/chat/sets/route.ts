/**
 * POST /api/org/[orgId]/products/[id]/chat/sets — one saved set of answers, numbers or copied answers (listing-chat D3). A seen
 * `setId` replays. No model is called, so it saves with the feature off (R13).
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { chatSetSchema } from "@/lib/validation/schemas/chat.schema";
import { chatSetService } from "@server/listing/chat/chat-set.service";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const body = chatSetSchema.parse(await request.json());
  return NextResponse.json(await chatSetService.save(scope.orgId, params.id, body, { userId: scope.userId, team: false }));
});
