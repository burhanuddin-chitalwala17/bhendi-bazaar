import { PageHeader, PageShell } from "@/components/shared/page-shell";
import { MessagingSettings } from "@/components/campaigns/messaging-settings";
import { MESSAGING_COPY } from "@/components/campaigns/messaging-copy";
import { SHOP_DETAILS_COPY } from "@/components/org/shop-details/shop-details-copy";
import { requireOrgMember } from "@/lib/org-auth";
import { messagingPageService } from "@server/campaigns/messaging-page.service";
import { ROUTES } from "@server/shared/routes";

/** Shop details → Messaging (whatsapp-sending R8, ux.md): any member may change it, and who did is recorded (R9). */
export default async function MessagingPage({ params, searchParams }: { params: Promise<{ orgId: string }>; searchParams: Promise<{ limit?: string | string[] }> }) {
  const { orgId } = await params;
  const { limit } = await searchParams;
  const scope = await requireOrgMember(orgId);
  const page = await messagingPageService.page(scope.orgId);
  return (
    <PageShell width="narrow">
      <PageHeader help="details" title={MESSAGING_COPY.title} description={MESSAGING_COPY.help} back={{ href: ROUTES.org.shopDetails(scope.orgId), label: SHOP_DETAILS_COPY.title }} />
      {/* Keyed on the version read, so Load latest (a refresh) remounts with the newer values. */}
      <MessagingSettings key={page.settings.version} orgId={scope.orgId} initial={page} openLimit={limit === "1" && page.connected} />
    </PageShell>
  );
}
