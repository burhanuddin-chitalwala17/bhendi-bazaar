/** POST /api/org/[orgId]/audience/lists/[id]/members - Add to list: picked contacts into the shop's own picked list (audience Q21). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { addToListSchema } from "@/lib/validation/schemas/audience-list.schema";
import { contactListService } from "@server/audience/contact-list.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const POST = withOrg<{ orgId: string; id: string }>(
  async (request, scope, params) => {
    const { selection } = addToListSchema.parse(await request.json());
    return NextResponse.json({ list: await contactListService.addToList(scope.orgId, params.id, selection) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
