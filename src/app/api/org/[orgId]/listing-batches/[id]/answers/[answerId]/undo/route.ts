/** POST /api/org/[orgId]/listing-batches/[id]/answers/[answerId]/undo — puts back the batch's last apply, product by product (bulk-photo-drop D7, Q10). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { answerService } from "@server/listing/bulk/answer.service";
import { batchUndoSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const POST = withOrg<{ orgId: string; id: string; answerId: string }>(async (request, scope, params) => {
  const body = batchUndoSchema.parse(await request.json());
  return NextResponse.json(await answerService.undo(scope.orgId, scope.userId, params.id, params.answerId, body.activeSeconds));
});
