/** POST /api/org/[orgId]/products/[id]/chat/switch — the seller moved between the chat and the form; counted for M8 (listing-chat D11, R17). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { chatSwitchSchema } from "@/lib/validation/schemas/chat.schema";
import { chatService } from "@server/listing/chat/chat.service";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const { to, question } = chatSwitchSchema.parse(await request.json());
  await chatService.switched(scope.orgId, params.id, to, question);
  return NextResponse.json({ ok: true });
});
