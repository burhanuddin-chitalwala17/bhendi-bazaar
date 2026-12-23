/** GET /api/admin/orgs/[id]/assist/usage — the team's twin of the shop's usage line; the shop is the path's (ai-listing-assist Q37). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { assistService } from "@server/listing/assist/assist.service";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePlatformAdmin();
    const { id } = await params;
    return NextResponse.json(await assistService.usage(id));
  } catch (error) {
    return toErrorResponse(error, "Couldn't read the usage just now.");
  }
}
