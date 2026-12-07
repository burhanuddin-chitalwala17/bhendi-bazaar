/** DELETE /api/org/[orgId]/messaging/templates/[id] — archived here, deleted at WhatsApp (Q7, R9). */
import { NextResponse } from "next/server";

import { withOrg } from "@/lib/org-auth";
import { whatsAppTemplateService } from "@server/campaigns/whatsapp-template.service";

export const DELETE = withOrg<{ orgId: string; id: string }>(async (_request, scope, { id }) => {
  await whatsAppTemplateService.archive(scope.orgId, scope.userId, id);
  return new NextResponse(null, { status: 204 });
});
