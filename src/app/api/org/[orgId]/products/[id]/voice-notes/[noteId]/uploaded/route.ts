/** POST /api/org/[orgId]/products/[id]/voice-notes/[noteId]/uploaded — the bytes are up: check them and queue the note (voice-input D3). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { voiceNoteIdSchema } from "@/lib/validation/schemas/voice-note.schema";
import { voiceService } from "@server/content/voice/voice.service";

export const POST = withOrg<{ orgId: string; id: string; noteId: string }>(async (_request, scope, params) => {
  const noteId = voiceNoteIdSchema.parse(params.noteId);
  return NextResponse.json(await voiceService.uploaded({ orgId: scope.orgId, userId: scope.userId, productId: params.id }, noteId));
});
