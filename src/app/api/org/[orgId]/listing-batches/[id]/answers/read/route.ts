/** POST /api/org/[orgId]/listing-batches/[id]/answers/read — a typed "Other" read as one of the fact's permitted answers; AI listing (bulk-photo-drop D7, D12). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { answerReadService } from "@server/listing/bulk/answer-read.service";
import { batchAnswerReadSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const POST = withOrg<{ orgId: string; id: string }>(
  async (request, scope, params) => {
    const body = batchAnswerReadSchema.parse(await request.json());
    return NextResponse.json(await answerReadService.read(scope.orgId, params.id, body.factKey, body.text, request.signal, body.activeSeconds));
  },
  { feature: FEATURE.AI_LISTING },
);
