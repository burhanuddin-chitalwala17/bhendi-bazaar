/** GET /api/admin/products/[id]/chat/copy-preview?from=<id> — the team's twin of the copy preview; reads only (listing-chat D6). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { chatCopyPreviewQuerySchema } from "@/lib/validation/schemas/chat.schema";
import { productTeamService } from "@server/catalog/product-team.service";
import { chatSetService } from "@server/listing/chat/chat-set.service";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePlatformAdminId();
    const { id } = await params;
    const { from } = chatCopyPreviewQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await chatSetService.copyPreview(orgId, id, from), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error, "Couldn't read that product just now.");
  }
}
