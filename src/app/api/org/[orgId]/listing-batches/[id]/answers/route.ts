/** POST /api/org/[orgId]/listing-batches/[id]/answers — "Apply to these" writes one answer to each ticked product; "Not sure" records a skip. Free: a chip needs no model (bulk-photo-drop D7, D12). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { answerService } from "@server/listing/bulk/answer.service";
import { batchAnswersSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const body = batchAnswersSchema.parse(await request.json());
  if (body.mode === "skip") return NextResponse.json(await answerService.skip(scope.orgId, params.id, body.factKey, body.productIds, body.activeSeconds));
  return NextResponse.json(await answerService.apply(scope.orgId, scope.userId, params.id, body.factKey, body.answer, body.products, body.activeSeconds));
});
