/**
 * POST /api/org/[orgId]/products/[id]/sell-places/preview — the same read with the device's unsaved values (sale-preview D1, Q12).
 * A POST because the values are a body; it writes nothing and calls no marketplace.
 */
import { NextResponse } from "next/server";
import { DomainError } from "@server/shared/domain-error";
import { withOrg } from "@/lib/org-auth";
import { sellPlacesService } from "@server/channels/sell-places.service";
import { sellPlacesPreviewSchema } from "@/lib/validation/schemas/sell-places.schema";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const raw = await request.json().catch(() => {
    throw new DomainError("The request body is not valid JSON");
  });
  const body = sellPlacesPreviewSchema.parse(raw);
  return NextResponse.json(await sellPlacesService.preview(scope.orgId, params.id, body), { headers: { "Cache-Control": "no-store" } });
});
