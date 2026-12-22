/**
 * POST /api/admin/products/[id]/suggest — the team's twin of the shop's ask: it counts against the product's shop and
 * honours that shop's switch (ai-listing-assist Q37).
 */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { productTeamService } from "@server/catalog/product-team.service";
import { suggestRequestSchema } from "@/lib/validation/schemas/assist.schema";
import { assistService } from "@server/listing/assist/assist.service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const arrivedAt = Date.now();
    const { id } = await params;
    const body = suggestRequestSchema.parse(await request.json());
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await assistService.suggest({ orgId, productId: id, askId: body.askId, notes: body.notes, readId: body.readId, arrivedAt, signal: request.signal, actor: { userId: adminId, team: true } }));
  } catch (error) {
    return toErrorResponse(error, "Couldn't write a suggestion just now.");
  }
}
