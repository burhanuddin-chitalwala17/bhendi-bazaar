/**
 * POST /api/org/[orgId]/media/video-status — how this org's hosted videos are doing, for the
 * product editor's rows that are not saved yet. A read, sent as a POST so the URLs travel in a body.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { videoStatusService } from "@server/catalog/video-status.service";
import { videoStatusQuerySchema } from "@/lib/validation/schemas/media-library.schema";

export const POST = withOrg<{ orgId: string }>(async (request, scope) => {
  try {
    const { refs } = videoStatusQuerySchema.parse(await request.json());
    return NextResponse.json(await videoStatusService.statuses(scope.orgId, refs));
  } catch (error) {
    return toErrorResponse(error, "Could not read the videos' status");
  }
});
