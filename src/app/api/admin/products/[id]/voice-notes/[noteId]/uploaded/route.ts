/** POST /api/admin/products/[id]/voice-notes/[noteId]/uploaded — the team's twin of the shop's (voice-input D7). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { productTeamService } from "@server/catalog/product-team.service";
import { voiceNoteIdSchema } from "@/lib/validation/schemas/voice-note.schema";
import { voiceService } from "@server/content/voice/voice.service";

export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string; noteId: string }> }) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id, noteId } = await params;
    const note = voiceNoteIdSchema.parse(noteId);
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await voiceService.uploaded({ orgId, userId: adminId, productId: id }, note));
  } catch (error) {
    return toErrorResponse(error, "Couldn't finish your voice note.");
  }
}
