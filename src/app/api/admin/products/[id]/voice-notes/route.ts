/**
 * POST /api/admin/products/[id]/voice-notes and GET …?box=&factKey= — the team's twins of the shop's, counted against the
 * product's own shop and honouring its switch (voice-input D7; ai-listing-assist Q37).
 */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { productTeamService } from "@server/catalog/product-team.service";
import { voiceNoteCreateSchema, voiceNoteListQuerySchema } from "@/lib/validation/schemas/voice-note.schema";
import { voiceService } from "@server/content/voice/voice.service";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id } = await params;
    const body = voiceNoteCreateSchema.parse(await request.json());
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await voiceService.create({ orgId, userId: adminId, productId: id }, body), { status: 201 });
  } catch (error) {
    return toErrorResponse(error, "Couldn't start your voice note.");
  }
}

export async function GET(request: NextRequest, { params }: Ctx) {
  try {
    const adminId = await requirePlatformAdminId();
    const { id } = await params;
    const query = voiceNoteListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    const orgId = await productTeamService.shopOf(id);
    return NextResponse.json(await voiceService.undelivered({ orgId, userId: adminId, productId: id }, query.box, query.factKey ?? null));
  } catch (error) {
    return toErrorResponse(error, "Couldn't read your voice notes.");
  }
}
