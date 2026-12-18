/** POST /api/org/[orgId]/listing-batches/[id]/photos — registers every picked file before any bytes move (bulk-photo-drop D2). */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { batchService } from "@server/listing/bulk/batch.service";
import { batchPhotosSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const body = batchPhotosSchema.parse(await request.json());
  return NextResponse.json(await batchService.registerPhotos(scope.orgId, params.id, body.photos, body.activeSeconds));
});
