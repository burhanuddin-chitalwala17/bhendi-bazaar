/** POST /api/org/[orgId]/listing-batches/[id]/close — closes the batch; one being made closes once every draft is made (D10). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { batchService } from "@server/listing/bulk/batch.service";
import { batchCloseSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const body = batchCloseSchema.parse(await request.json());
  return NextResponse.json(await batchService.close(scope.orgId, params.id, body.activeSeconds));
});
