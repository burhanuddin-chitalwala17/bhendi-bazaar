/**
 * POST /api/org/[orgId]/products/[id]/voice-notes — reserve a spoken note and get its ten-minute upload link (voice-input D3, D5).
 * GET  /api/org/[orgId]/products/[id]/voice-notes?box=&factKey= — this box's notes written out and not yet received (D6, Q17).
 * Only the create is the AI listing feature: the rest finish what it paid for.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { voiceNoteCreateSchema, voiceNoteListQuerySchema } from "@/lib/validation/schemas/voice-note.schema";
import { voiceService } from "@server/content/voice/voice.service";

type Params = { orgId: string; id: string };

export const POST = withOrg<Params>(
  async (request, scope, params) => {
    const body = voiceNoteCreateSchema.parse(await request.json());
    return NextResponse.json(await voiceService.create({ orgId: scope.orgId, userId: scope.userId, productId: params.id }, body), { status: 201 });
  },
  { feature: FEATURE.AI_LISTING },
);

export const GET = withOrg<Params>(async (request, scope, params) => {
  const query = voiceNoteListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
  return NextResponse.json(await voiceService.undelivered({ orgId: scope.orgId, userId: scope.userId, productId: params.id }, query.box, query.factKey ?? null));
});
