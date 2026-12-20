/**
 * POST /api/org/[orgId]/products/[id]/chat/sets — one saved set of answers, numbers or copied answers (listing-chat D3). A seen
 * `setId` replays. No model is called, so it saves with the feature off (R13).
 * `sendTo` (sale-preview D6, "Save and send to {marketplace}"): once the set has saved, the one marketplace named is started
 * through channels, composed here because listing never imports channels. The answers stand whatever the send does.
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { chatSetSchema } from "@/lib/validation/schemas/chat.schema";
import { sellPlacesService } from "@server/channels/sell-places.service";
import { chatSetService } from "@server/listing/chat/chat-set.service";

export const POST = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const { sendTo, ...body } = chatSetSchema.parse(await request.json());
  const saved = await chatSetService.save(scope.orgId, params.id, body, { userId: scope.userId, team: false });
  if (!sendTo || saved.status !== "saved") return NextResponse.json(saved);
  return NextResponse.json({ ...saved, ...(await sellPlacesService.sendAfterSave(scope.orgId, params.id, sendTo)) });
});
