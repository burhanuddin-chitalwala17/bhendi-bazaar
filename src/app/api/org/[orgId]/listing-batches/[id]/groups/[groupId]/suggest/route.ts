/** POST /api/org/[orgId]/listing-batches/[id]/groups/[groupId]/suggest — "Try again" on a queue row: the form's ask on that product; AI listing (bulk-photo-drop D5). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { suggestService } from "@server/listing/bulk/suggest.service";
import { batchSuggestRetrySchema } from "@/lib/validation/schemas/listing-batch.schema";

export const POST = withOrg<{ orgId: string; id: string; groupId: string }>(
  async (request, scope, params) => {
    const arrivedAt = Date.now();
    const body = batchSuggestRetrySchema.parse(await request.json());
    return NextResponse.json(await suggestService.retry(scope.orgId, params.id, params.groupId, { ...body, arrivedAt, signal: request.signal }));
  },
  { feature: FEATURE.AI_LISTING },
);
