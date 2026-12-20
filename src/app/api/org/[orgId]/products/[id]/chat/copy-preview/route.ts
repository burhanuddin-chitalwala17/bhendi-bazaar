/** GET /api/org/[orgId]/products/[id]/chat/copy-preview?from=<id> — what Copy answers would copy from one of the shop's products (listing-chat D6). Reads only. */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { chatCopyPreviewQuerySchema } from "@/lib/validation/schemas/chat.schema";
import { chatSetService } from "@server/listing/chat/chat-set.service";

export const GET = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const { from } = chatCopyPreviewQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  return NextResponse.json(await chatSetService.copyPreview(scope.orgId, params.id, from), { headers: { "Cache-Control": "no-store" } });
});
