/** POST /api/org/[orgId]/listing-batches/[id]/make — makes a draft of each checked group; free, with or without AI listing (bulk-photo-drop D5, D12). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { makeService } from "@server/listing/bulk/make.service";
import { batchMakeSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const body = batchMakeSchema.parse(await request.json());
  return NextResponse.json(await makeService.request(scope.orgId, params.id, body.activeSeconds), { status: 202 });
});
