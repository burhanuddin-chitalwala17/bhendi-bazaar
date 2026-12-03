import Link from "next/link";

import { PageHeader, PageShell } from "@/components/shared/page-shell";
import { TemplateList } from "@/components/campaigns/template-list";
import { MESSAGING_COPY } from "@/components/campaigns/messaging-copy";
import { Button } from "@/components/ui/button";
import { requireOrgMember } from "@/lib/org-auth";
import { whatsAppTemplateService } from "@server/campaigns/whatsapp-template.service";
import { ROUTES } from "@server/shared/routes";

/** Message templates (whatsapp-sending R5–R7, ux.md "State matrix — Templates"). */
export default async function MessageTemplatesPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const scope = await requireOrgMember(orgId);
  const templates = await whatsAppTemplateService.list(scope.orgId);
  return (
    <PageShell width="narrow">
      <PageHeader
        help="details"
        title={MESSAGING_COPY.templates.title}
        description={MESSAGING_COPY.templates.help}
        back={{ href: ROUTES.org.messaging(scope.orgId), label: MESSAGING_COPY.templates.back }}
        actions={
          <Button asChild>
            <Link href={ROUTES.org.newMessageTemplate(scope.orgId)}>{MESSAGING_COPY.templates.new}</Link>
          </Button>
        }
      />
      <TemplateList orgId={scope.orgId} templates={templates} />
    </PageShell>
  );
}
