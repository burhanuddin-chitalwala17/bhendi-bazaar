/**
 * GET  /api/org/[orgId]/channels/[channel]/bulk - the bulk page's counts and fix groups, and its latest run (bulk-publish R1, R2)
 * POST /api/org/[orgId]/channels/[channel]/bulk - start a run of the ready products and waiting changes, or return the one at work (D3)
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { FEATURE } from "@/components/subscriptions/features";
import { bulkPublishService } from "@server/channels/bulk-publish.service";
import { bulkRunService } from "@server/channels/bulk-run.service";
import { isListingSource } from "@server/channels/channel-connection.types";
import { NotFoundError } from "@server/shared/domain-error";

export const GET = withOrg<{ orgId: string; channel: string }>(async (_request, scope, params) => {
  if (!isListingSource(params.channel)) throw new NotFoundError("Channel");
  const [overview, run] = await Promise.all([
    bulkPublishService.overview(scope.orgId, params.channel),
    bulkRunService.current(scope.orgId, params.channel),
  ]);
  return NextResponse.json({ overview, run });
});

export const POST = withOrg<{ orgId: string; channel: string }>(async (_request, scope, params) => {
  return NextResponse.json(await bulkRunService.start(scope.orgId, params.channel));
}, { feature: FEATURE.CHANNELS });
