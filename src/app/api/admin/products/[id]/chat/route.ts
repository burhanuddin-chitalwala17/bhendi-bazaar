/** GET /api/admin/products/[id]/chat — the team's twin of the chat read, for the product's own shop (listing-chat D12, R14). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { chatPageQuerySchema } from "@/lib/validation/schemas/chat.schema";
import { productTeamService } from "@server/catalog/product-team.service";
import { chatService } from "@server/listing/chat/chat.service";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id } = await params;
    const orgId = await productTeamService.shopOf(id);
    const query = chatPageQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const viewer = { userId: adminId, team: true };
    const body = query.before
      ? await chatService.page(orgId, id, { before: query.before }, viewer)
      : query.after
        ? await chatService.page(orgId, id, { after: query.after }, viewer)
        : await chatService.open(orgId, id, viewer);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error, "Couldn't open the chat just now.");
  }
}
