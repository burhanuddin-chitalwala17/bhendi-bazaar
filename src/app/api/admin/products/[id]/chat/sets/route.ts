/** POST /api/admin/products/[id]/chat/sets — the team's twin of a saved set, from "Bhendi-Bazaar.Com team" with the reason the shop will read (listing-chat D9, R14). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { teamChatSetSchema } from "@/lib/validation/schemas/chat.schema";
import { productTeamService } from "@server/catalog/product-team.service";
import { recordAdminActions } from "@server/shared/audit/audit.service";
import { PRODUCT_AUDIT_ACTION } from "@server/catalog/product-bulk.types";
import { sellPlacesService } from "@server/channels/sell-places.service";
import { chatSetService } from "@server/listing/chat/chat-set.service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id } = await params;
    const { reason, sendTo, ...body } = teamChatSetSchema.parse(await request.json());
    const orgId = await productTeamService.shopOf(id);
    const saved = await chatSetService.save(orgId, id, body, { userId: adminId, team: true, reason });
    if (!sendTo || saved.status !== "saved") return NextResponse.json(saved);
    // The team's send is recorded as the team's add is: one entry per marketplace started (sale-preview D4, D6).
    const sent = await sellPlacesService.sendAfterSave(orgId, id, sendTo);
    await recordAdminActions((sent.sent?.kept ?? []).map((channel) => ({ adminId, action: PRODUCT_AUDIT_ACTION.SENT, resource: "Product", resourceId: id, metadata: { orgId, channel, reason } })));
    return NextResponse.json({ ...saved, ...sent });
  } catch (error) {
    return toErrorResponse(error, "Couldn't save. Try again.");
  }
}
