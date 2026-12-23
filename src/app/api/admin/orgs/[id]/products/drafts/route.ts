/**
 * POST /api/admin/orgs/[id]/products/drafts — the team starts a draft for a shop (listing-drafts D13, R11).
 * The shop is the path's, never the body's (Invariant 4); the reason is the one the shop will read.
 */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { teamProductDraftCreateSchema } from "@/lib/validation/schemas/product-draft.schema";
import { productTeamService } from "@server/catalog/product-team.service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id: orgId } = await params;
    const body = teamProductDraftCreateSchema.parse(await request.json());
    return NextResponse.json(await productTeamService.createDraft(orgId, body, adminId), { status: 201 });
  } catch (error) {
    return toErrorResponse(error, "Couldn't save. Try again.");
  }
}
