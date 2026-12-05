/** GET /api/org/[orgId]/inbox/changes?after= - what changed since the cursor; 304 when nothing did (inbox-core D11, A-D14) */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { inboxRead } from "@server/inbox/inbox-read.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { inboxChangesQuerySchema, queryOf } from "@/lib/validation/schemas/inbox-read.schema";

export const GET = withOrg(async (request, scope) => {
  const changes = await inboxRead.changes(scope.orgId, inboxChangesQuerySchema.parse(queryOf(request.url)));
  return changes ? NextResponse.json(changes) : new NextResponse(null, { status: 304 });
}, { feature: FEATURE.SOCIAL_SELLING });
