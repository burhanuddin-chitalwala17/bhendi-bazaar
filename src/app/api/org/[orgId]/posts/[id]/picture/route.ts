/** GET /api/org/[orgId]/posts/[id]/picture - what Make a picture starts from: shape, photos to follow, Add words (social-posts D1). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { socialPictureService } from "@server/content/social-picture.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const GET = withOrg<{ orgId: string; id: string }>(async (_request, scope, params) => {
  return NextResponse.json({ presets: await socialPictureService.presets(scope.orgId, params.id) });
}, { feature: FEATURE.SOCIAL_SELLING });
