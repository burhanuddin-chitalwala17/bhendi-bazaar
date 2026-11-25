/** GET /api/org/[orgId]/inbox/conversations/[id] - a thread's newest messages, or the page before `before` (inbox-core R2, R3, R8) */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { inboxRead } from "@server/inbox/inbox-read.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { inboxThreadQuerySchema, queryOf } from "@/lib/validation/schemas/inbox-read.schema";

type Params = { orgId: string; id: string };

export const GET = withOrg<Params>(async (request, scope, params) => {
  const { before } = inboxThreadQuerySchema.parse(queryOf(request.url));
  const cursors = await inboxRead.cursors(scope.orgId, params.id);
  return NextResponse.json({ ...(await inboxRead.thread(scope.orgId, params.id, before)), ...cursors });
}, { feature: FEATURE.SOCIAL_SELLING });
