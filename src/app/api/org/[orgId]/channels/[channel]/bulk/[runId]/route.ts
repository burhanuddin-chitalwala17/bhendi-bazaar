/**
 * GET   /api/org/[orgId]/channels/[channel]/bulk/[runId] - a run's review and progress (bulk-publish R4, R5)
 * PATCH /api/org/[orgId]/channels/[channel]/bulk/[runId] - tick, choose a page, or accept every suggestion (R3, R4)
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@/components/subscriptions/features";
import { bulkRunChangeSchema } from "@/lib/validation/schemas/bulk-publish.schema";
import { bulkRunService } from "@server/channels/bulk-run.service";

type Params = { orgId: string; channel: string; runId: string };

export const GET = withOrg<Params>(async (_request, scope, params) => {
  return NextResponse.json(await bulkRunService.get(scope.orgId, params.channel, params.runId));
});

export const PATCH = withOrg<Params>(async (request, scope, params) => {
  const { version, change } = bulkRunChangeSchema.parse(await request.json());
  return NextResponse.json(await bulkRunService.change(scope.orgId, params.channel, params.runId, version, change));
}, { feature: FEATURE.CHANNELS });
