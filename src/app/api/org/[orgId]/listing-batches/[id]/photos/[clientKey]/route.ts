/** PATCH /api/org/[orgId]/listing-batches/[id]/photos/[clientKey] — one photo's outcome: uploaded with its asset, failed, or waiting (D2). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { batchService } from "@server/listing/bulk/batch.service";
import { batchPhotoReportSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const PATCH = withOrg<{ orgId: string; id: string; clientKey: string }>(async (request, scope, params) => {
  const body = batchPhotoReportSchema.parse(await request.json());
  await batchService.reportPhoto(scope.orgId, params.id, params.clientKey, body, body.activeSeconds);
  return NextResponse.json({ ok: true });
});
