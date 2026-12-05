/** GET /api/org/[orgId]/inbox/conversations - one page of a tab, filtered or searched (inbox-core R1, R4a, R11) */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { inboxRead } from "@server/inbox/inbox-read.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { inboxListQuerySchema, queryOf } from "@/lib/validation/schemas/inbox-read.schema";

export const GET = withOrg(async (request, scope) => {
  const query = inboxListQuerySchema.parse(queryOf(request.url));
  // The cursors come first, so a change made while the page is read reaches the poll too (D11).
  const cursors = await inboxRead.cursors(scope.orgId);
  const page = query.q ? await inboxRead.search(scope.orgId, query.platform, query.q) : await inboxRead.list(scope.orgId, query);
  return NextResponse.json({ ...page, after: cursors.after });
}, { feature: FEATURE.SOCIAL_SELLING });
