/**
 * GET /api/org/[orgId]/listing-batches/current?since={version} — the open batch: "unchanged" in one statement when the
 * version matches, else in full (bulk-photo-drop D6). A read, so it never finishes a batch.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { batchService } from "@server/listing/bulk/batch.service";
import { batchSinceSchema } from "@/lib/validation/schemas/listing-batch.schema";

export const GET = withOrg(async (request, scope) => {
  const since = batchSinceSchema.parse(new URL(request.url).searchParams.get("since") ?? undefined);
  const current = await batchService.current(scope.orgId, since < 0 ? undefined : since);
  return NextResponse.json(current, { headers: { "Cache-Control": "no-store" } });
});
