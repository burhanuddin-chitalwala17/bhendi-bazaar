/**
 * GET /api/org/[orgId]/channels/whatsapp/catalogue - the card line and its details view
 *
 * What is in the shop's WhatsApp catalogue, left out by why, refused with Meta's reason (whatsapp-catalogue
 * D7, R9, R10). A read that draws the card, so free; null with no live catalogue. `?part=line` reads the
 * counts alone, for the card's polls.
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { whatsappCatalogueView } from "@server/channels/whatsapp-catalogue/catalogue-view.service";

export const GET = withOrg<{ orgId: string }>(async (request, scope) => {
  if (new URL(request.url).searchParams.get("part") === "line") {
    return NextResponse.json({ line: await whatsappCatalogueView.line(scope.orgId), details: null });
  }
  const [line, details] = await Promise.all([whatsappCatalogueView.line(scope.orgId), whatsappCatalogueView.details(scope.orgId)]);
  return NextResponse.json({ line, details });
});
