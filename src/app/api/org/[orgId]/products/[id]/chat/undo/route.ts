/** POST /api/org/[orgId]/products/[id]/chat/undo — puts the last saved set back, while the product is as that set left it (listing-chat D3, Q3). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { chatUndoSchema } from "@/lib/validation/schemas/chat.schema";
import { chatSetService } from "@server/listing/chat/chat-set.service";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const body = chatUndoSchema.parse(await request.json());
  return NextResponse.json(await chatSetService.undo(scope.orgId, params.id, body, { userId: scope.userId, team: false }));
});
