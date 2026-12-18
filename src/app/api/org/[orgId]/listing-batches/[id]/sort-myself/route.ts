/** POST /api/org/[orgId]/listing-batches/[id]/sort-myself — every photo in one group to sort by hand; free, works with AI listing off (bulk-photo-drop D3, D12). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { sortService } from "@server/listing/bulk/sort.service";
import { batchSortSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const body = batchSortSchema.parse(await request.json());
  return NextResponse.json(await sortService.sortMyself(scope.orgId, params.id, body.activeSeconds));
});
