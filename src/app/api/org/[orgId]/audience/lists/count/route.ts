/** POST /api/org/[orgId]/audience/lists/count - a filter's live count while it is made: "38 opted in" (audience ux.md journey 4). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { countListSchema } from "@/lib/validation/schemas/audience-list.schema";
import { contactListService } from "@server/audience/contact-list.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

// POST: a filter is a body, not a query string; nothing is written.
export const POST = withOrg<{ orgId: string }>(
  async (request, scope) => {
    const { filter } = countListSchema.parse(await request.json());
    return NextResponse.json({ optedIn: await contactListService.countFilter(scope.orgId, filter) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
