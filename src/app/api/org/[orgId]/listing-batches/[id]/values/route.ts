/** POST /api/org/[orgId]/listing-batches/[id]/values — one price, MRP, weight or stock for a ticked selection, after the read-back; nothing goes on sale (bulk-photo-drop D8, A7). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { valuesService } from "@server/listing/bulk/values.service";
import { batchValuesSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const body = batchValuesSchema.parse(await request.json());
  return NextResponse.json(await valuesService.set(scope.orgId, scope.userId, params.id, body));
});
