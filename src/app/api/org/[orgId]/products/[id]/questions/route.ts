/**
 * GET /api/org/[orgId]/products/[id]/questions — what buyers will still want to know about this
 * product, from its saved answers (ai-listing-assist D14). Calls no model, so it works when
 * suggestions are off; the device drops a card as it is answered and re-reads after Save.
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { listingQuestionsService } from "@server/listing/listing-questions.service";

export const GET = withOrg<{ orgId: string; id: string }>(async (_request, scope, params) => {
  // The org is the verified membership's, and the service refuses a product of any other shop.
  return NextResponse.json(await listingQuestionsService.forProduct(scope.orgId, params.id));
});
