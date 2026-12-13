/** POST /api/org/[orgId]/messaging/templates — a shop's own template, or its copy of one, submitted to WhatsApp (R6, spec A5). */
import { NextResponse } from "next/server";

import { withOrg } from "@/lib/org-auth";
import { newTemplateSchema } from "@/lib/validation/schemas/messaging.schema";
import { whatsAppTemplateService } from "@server/campaigns/whatsapp-template.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const POST = withOrg<{ orgId: string }>(
  async (request, scope) => {
    const input = newTemplateSchema.parse(await request.json());
    return NextResponse.json({ template: await whatsAppTemplateService.create(scope.orgId, scope.userId, input) }, { status: 201 });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
