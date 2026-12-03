/**
 * POST /api/org/[orgId]/channels/[channel]/bulk/[runId]/send - send what is ticked, at the version reviewed (bulk-publish R4–R6)
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@/components/subscriptions/features";
import { bulkRunSendSchema } from "@/lib/validation/schemas/bulk-publish.schema";
import { bulkRunService } from "@server/channels/bulk-run.service";

export const POST = withOrg<{ orgId: string; channel: string; runId: string }>(async (request, scope, params) => {
  const { version } = bulkRunSendSchema.parse(await request.json());
  return NextResponse.json(await bulkRunService.send(scope.orgId, params.channel, params.runId, version));
}, { feature: FEATURE.CHANNELS });
