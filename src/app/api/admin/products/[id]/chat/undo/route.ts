/** POST /api/admin/products/[id]/chat/undo — the team's twin of Undo (listing-chat D3, R14). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { teamChatUndoSchema } from "@/lib/validation/schemas/chat.schema";
import { productTeamService } from "@server/catalog/product-team.service";
import { chatSetService } from "@server/listing/chat/chat-set.service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id } = await params;
    const { reason, ...body } = teamChatUndoSchema.parse(await request.json());
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await chatSetService.undo(orgId, id, body, { userId: adminId, team: true, reason }));
  } catch (error) {
    return toErrorResponse(error, "Couldn't undo. Try again.");
  }
}
