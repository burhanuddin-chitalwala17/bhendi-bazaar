/** POST /api/org/[orgId]/audience/lists - a new list, by filter or from picked contacts (audience R5, A4, A7). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { createListSchema } from "@/lib/validation/schemas/audience-list.schema";
import { contactListService } from "@server/audience/contact-list.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const POST = withOrg<{ orgId: string }>(
  async (request, scope) => {
    const input = createListSchema.parse(await request.json());
    const list =
      "filter" in input
        ? await contactListService.createFilter(scope.orgId, input.name, input.filter)
        : await contactListService.createPicked(scope.orgId, input.name, input.selection);
    return NextResponse.json({ list }, { status: 201 });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
