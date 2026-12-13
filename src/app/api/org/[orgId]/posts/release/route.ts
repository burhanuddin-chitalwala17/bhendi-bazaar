/** POST /api/org/[orgId]/posts/release - Post now or a time for posts waiting under Saved, held or late (D5, D6, D8; Q13). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { postReleaseService } from "@server/social/post-release.service";
// A waiting place is released only once its plug says it is connected (post-composer D2).
import "@server/social/status-handoff.plug";
import "@server/channels/instagram-publish.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { postReleaseSchema } from "@/lib/validation/schemas/post.schema";

export const POST = withOrg<{ orgId: string }>(
  async (request, scope) => {
    const body = postReleaseSchema.parse(await request.json());
    return NextResponse.json(await postReleaseService.release(scope.orgId, body));
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
