/** POST /api/org/[orgId]/inbox/conversations/[id]/read - opening a thread marks it read for every member (inbox-core Q3, D4) */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { inboxRead } from "@server/inbox/inbox-read.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { inboxMarkReadSchema } from "@/lib/validation/schemas/inbox-read.schema";

type Params = { orgId: string; id: string };

export const POST = withOrg<Params>(async (request, scope, params) => {
  const { seenThrough } = inboxMarkReadSchema.parse(await request.json());
  return NextResponse.json(await inboxRead.markRead(scope.orgId, params.id, seenThrough));
}, { feature: FEATURE.SOCIAL_SELLING });
