/**
 * PATCH  /api/admin/products/[id]/draft — the team's autosave of a shop's draft (listing-drafts D13).
 * DELETE /api/admin/products/[id]/draft — the team removes a shop's draft.
 */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { productDraftSaveSchema } from "@/lib/validation/schemas/product-draft.schema";
import { productTeamService } from "@server/catalog/product-team.service";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id } = await params;
    const body = productDraftSaveSchema.parse(await request.json());
    return NextResponse.json(await productTeamService.saveDraft(id, body, adminId));
  } catch (error) {
    return toErrorResponse(error, "Couldn't save. Try again.");
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePlatformAdminId();
    const { id } = await params;
    return NextResponse.json(await productTeamService.removeDraft(id));
  } catch (error) {
    return toErrorResponse(error, "Couldn't remove the draft. Try again.");
  }
}
