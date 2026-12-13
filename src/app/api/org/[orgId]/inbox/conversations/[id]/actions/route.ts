/**
 * GET /api/org/[orgId]/inbox/conversations/[id]/actions - the templates this thread may send (inbox-whatsapp D3).
 * POST - hide or unhide a comment, answer it by one DM (inbox-instagram D3, D4), or send a template (inbox-whatsapp D3).
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { conversationActionSchema } from "@/lib/validation/schemas/inbox-reply.schema";
import { inboxActions } from "@server/inbox/inbox-actions.service";
import { inboxSendService } from "@server/inbox/inbox-send.service";
import { inboxTemplates } from "@server/inbox/inbox-template.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const GET = withOrg<{ orgId: string; id: string }>(
  async (_request, scope, params) => NextResponse.json({ templates: await inboxTemplates.choices(scope.orgId, params.id) }),
  { feature: FEATURE.SOCIAL_SELLING },
);

export const POST = withOrg<{ orgId: string; id: string }>(
  async (request, scope, params) => {
    const body = conversationActionSchema.parse(await request.json());
    if (body.action === "send_template") {
      const sent = await inboxTemplates.send(scope.orgId, scope.userId, params.id, { clientId: body.clientId, templateId: body.templateId });
      return NextResponse.json({ template: sent }, { status: 201 });
    }
    if (body.action === "private_reply") {
      const reply = await inboxSendService.privateReply(scope.orgId, scope.userId, params.id, { clientId: body.clientId, text: body.text });
      return NextResponse.json({ reply }, { status: 201 });
    }
    const comment = await inboxActions.setCommentHidden(scope.orgId, params.id, body.messageId, body.action === "hide_comment");
    return NextResponse.json({ comment });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
