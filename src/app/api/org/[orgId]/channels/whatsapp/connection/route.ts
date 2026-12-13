/**
 * GET    /api/org/[orgId]/channels/whatsapp/connection - whether setup is still running, for the card's poll
 * DELETE /api/org/[orgId]/channels/whatsapp/connection - disconnect WhatsApp
 *
 * Disconnect unsubscribes our app, deletes the token and keeps the record (connect-whatsapp D7, R12).
 * Free, as every disconnect is; so is the read that draws the card.
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { whatsappConnection } from "@server/channels/whatsapp-connection.service";

export const GET = withOrg<{ orgId: string }>(async (_request, scope) => {
  return NextResponse.json({ settingUp: await whatsappConnection.settingUp(scope.orgId) });
});

export const DELETE = withOrg<{ orgId: string }>(async (_request, scope) => {
  await whatsappConnection.disconnect(scope.orgId, scope.userId);
  return NextResponse.json({ ok: true });
});
