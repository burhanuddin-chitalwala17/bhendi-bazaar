/**
 * POST /api/org/[orgId]/listing-batches — opens the shop's batch, or returns the one already open (bulk-photo-drop D1, A11).
 * The org is the scope's, never the body's.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { batchService } from "@server/listing/bulk/batch.service";
import { batchCreateSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const POST = withOrg(async (request, scope) => {
  batchCreateSchema.parse(await request.json());
  const started = await batchService.start(scope.orgId);
  return NextResponse.json(started, { status: started.created ? 201 : 200 });
});
