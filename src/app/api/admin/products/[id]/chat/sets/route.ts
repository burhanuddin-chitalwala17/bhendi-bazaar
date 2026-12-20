/** POST /api/admin/products/[id]/chat/sets — the team's twin of a saved set, from "Bhendi-Bazaar.Com team" with the reason the shop will read (listing-chat D9, R14). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { teamChatSetSchema } from "@/lib/validation/schemas/chat.schema";
import { productTeamService } from "@server/catalog/product-team.service";
import { chatSetService } from "@server/listing/chat/chat-set.service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id } = await params;
    const { reason, ...body } = teamChatSetSchema.parse(await request.json());
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await chatSetService.save(orgId, id, body, { userId: adminId, team: true, reason }));
  } catch (error) {
    return toErrorResponse(error, "Couldn't save. Try again.");
  }
}
