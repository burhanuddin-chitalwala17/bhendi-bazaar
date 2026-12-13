/** POST /api/org/[orgId]/posts/[id]/schedule - the whole post, now or at an IST minute; also how a scheduled post is edited (D3, Q16). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { postService } from "@server/social/post.service";
// Each destination plug registers on import (post-composer D2); schedule refuses a kind with none.
import "@server/social/status-handoff.plug";
import "@server/channels/instagram-publish.service";
// The post's default comment-to-DM rule is made in schedule's transaction (comment-automations D2).
import "@server/automations/automations.hooks";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { postScheduleSchema } from "@/lib/validation/schemas/post.schema";

export const POST = withOrg<{ orgId: string; id: string }>(
  async (request, scope, params) => {
    const body = postScheduleSchema.parse(await request.json());
    return NextResponse.json({ post: await postService.schedule(scope.orgId, params.id, body) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
