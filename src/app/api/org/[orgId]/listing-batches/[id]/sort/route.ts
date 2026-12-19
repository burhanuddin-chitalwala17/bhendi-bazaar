/** POST /api/org/[orgId]/listing-batches/[id]/sort — queues the sort of a batch's photos into products; AI listing (bulk-photo-drop D3, D12). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { sortService } from "@server/listing/bulk/sort.service";
import { batchSortSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const POST = withOrg<{ orgId: string; id: string }>(
  async (request, scope, params) => {
    const body = batchSortSchema.parse(await request.json());
    return NextResponse.json(await sortService.request(scope.orgId, params.id, body.activeSeconds), { status: 202 });
  },
  { feature: FEATURE.AI_LISTING },
);
