/** PUT /api/org/[orgId]/listing-batches/[id]/groups — the shop's whole group list, against the version they read (bulk-photo-drop D4). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { sortService } from "@server/listing/bulk/sort.service";
import { batchGroupsSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const PUT = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const body = batchGroupsSchema.parse(await request.json());
  return NextResponse.json(await sortService.replaceGroups(scope.orgId, params.id, body.version, body.groups, body.activeSeconds));
});
