import { PageHeader, PageShell } from "@/components/shared/page-shell";
import { TemplateEditor } from "@/components/campaigns/template-editor";
import { MESSAGING_COPY } from "@/components/campaigns/messaging-copy";
import { draftFrom } from "@/components/campaigns/messaging-view";
import { requireOrgMember } from "@/lib/org-auth";
import { whatsAppTemplateService } from "@server/campaigns/whatsapp-template.service";
import { ROUTES } from "@server/shared/routes";

/** The template editor (ux.md journey 6), empty or as a copy of `from` (Copy and edit, Edit and resubmit, Restore; Q29). */
export default async function NewMessageTemplatePage({ params, searchParams }: { params: Promise<{ orgId: string }>; searchParams: Promise<{ from?: string | string[] }> }) {
  const { orgId } = await params;
  const { from } = await searchParams;
  const scope = await requireOrgMember(orgId);
  const source = typeof from === "string" ? ((await whatsAppTemplateService.list(scope.orgId)).find((t) => t.id === from) ?? null) : null;
  return (
    <PageShell width="wide">
      <PageHeader help="details" title={MESSAGING_COPY.editor.title} back={{ href: ROUTES.org.messageTemplates(scope.orgId), label: MESSAGING_COPY.templates.title }} />
      <TemplateEditor orgId={scope.orgId} initial={draftFrom(source)} />
    </PageShell>
  );
}
