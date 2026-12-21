/**
 * GET /api/org/[orgId]/products/[id]/chat — the product's conversation (listing-chat D12): its latest 30 messages, the
 * questions it walks and the product's state. `?before=<id>` pages earlier, `?after=<id>` asks what is new. Calls no model,
 * so it answers with the feature off. The chat is made here on first opening an existing product (R11), or, with `?fresh=1` from the chat that
 * made the draft, with the new product's own first line (D1).
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { chatPageQuerySchema } from "@/lib/validation/schemas/chat.schema";
import { chatService } from "@server/listing/chat/chat.service";
import { CHAT_SENTENCE } from "@server/listing/chat/chat.types";

export const GET = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const query = chatPageQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  const viewer = { userId: scope.userId, team: false };
  const body = query.before
    ? await chatService.page(scope.orgId, params.id, { before: query.before }, viewer)
    : query.after
      ? await chatService.page(scope.orgId, params.id, { after: query.after }, viewer)
      : await chatService.open(scope.orgId, params.id, viewer, query.fresh ? CHAT_SENTENCE.OPENED_NEW : undefined);
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
});
