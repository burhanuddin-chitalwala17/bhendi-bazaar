/**
 * POST /api/org/[orgId]/products/[id]/auto-scenes — start two Improve with AI pictures of the draft's cover photo, in the settings
 * the product's type suits best (auto-listing ux.md step 3). Never an error the shop must act on: a refusal (plan, allowance,
 * spend cap, no photo) answers `{ runs: [] }` and the shop lists with their own photos.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { autoScenesService } from "@server/content/auto-scenes.service";
import { FEATURE } from "@/components/subscriptions/features";

export const POST = withOrg<{ orgId: string; id: string }>(async (_request, scope, params) => {
  return NextResponse.json(await autoScenesService.start(scope.orgId, scope.userId, params.id));
  // A shop without image enhancement is refused here; the chat reads any refusal as "no pictures" and carries on.
}, { feature: FEATURE.IMAGE_ENHANCEMENT });
