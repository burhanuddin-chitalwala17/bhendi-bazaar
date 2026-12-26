import { redirect } from "next/navigation";
import { canAddProducts, requireOrgMember } from "@/lib/org-auth";
import { OrgSidebar } from "@/components/layout/OrgSidebar";
import { isDomainError } from "@server/shared/domain-error";
import { orgMemberRepository } from "@server/catalog/org.member.repository";
import { requireSession } from "@/lib/admin-auth";
import { PortalHeader } from "@/components/layout/PortalHeader";
import { PageShell } from "@/components/shared/page-shell";
import { ContactLauncher } from "@/components/support/contact-launcher";
import { PORTAL_COPY } from "@/components/layout/portal-copy";
import { Icon } from "@/components/ui/icon";
import { OrgSwitcher } from "@/components/org/org-switcher";
import { toPack } from "@server/analytics/attention.service";
import { ROUTES } from "@server/shared/routes";
import { ShopPlanProvider } from "@/components/subscriptions/plan-context";
import { BatchUploadProvider } from "@/components/listing/bulk/BatchUploadProvider";

/** The Orders tab's badge: parcels paid for and waiting on the shop. A failed read shows none, never a wrong one. */
async function toPackCount(orgId: string): Promise<number> {
  try {
    return (await toPack(orgId)).count;
  } catch {
    return 0;
  }
}

export default async function OrgLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;

  let features;
  let mayAdd = false;
  try {
    const scope = await requireOrgMember(orgId);
    features = scope.features;
    mayAdd = canAddProducts(scope.role);
  } catch (error) {
    if (isDomainError(error) && error.status === 401) {
      redirect(`${ROUTES.signIn}?callbackUrl=${ROUTES.org.home(orgId)}`);
    }
    redirect("/");
  }

  const session = await requireSession();
  const [orgs, packCount] = await Promise.all([orgMemberRepository.listOrgsForUser(session.user.id), toPackCount(orgId)]);
  const currentOrg = orgs.find((org) => org.id === orgId);
  const handle = currentOrg?.handle;

  if (currentOrg?.isBlocked) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <PageShell width="narrow" className="flex flex-col items-center gap-4 text-center">
          <div className="flex size-16 items-center justify-center rounded-full bg-destructive/10">
            <Icon name="blocked" size="xl" tone="destructive" />
          </div>
          <h1 className="font-heading text-headline font-semibold">{PORTAL_COPY.pausedTitle}</h1>
          <p className="text-body text-muted-foreground">{PORTAL_COPY.pausedBody}</p>
          <ContactLauncher className="min-h-11 border border-border px-4">
            {PORTAL_COPY.contactUs}
          </ContactLauncher>
        </PageShell>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen">
      <OrgSidebar orgId={orgId} orgs={orgs} signedIn={Boolean(session.user.email)} counts={{ orders: packCount }} />
      <div className="flex min-w-0 flex-1 flex-col">
        <PortalHeader
          name={session.user.name}
          email={session.user.email}
          label={PORTAL_COPY.headerLabel}
          storefrontHref={handle ? ROUTES.store(handle) : undefined}
          leading={<OrgSwitcher orgs={orgs} currentOrgId={orgId} variant="bar" />}
        />
        {/* Phone: clear the fixed tab bar, so the last row of every page stays tappable. */}
        <main className="min-w-0 flex-1 p-4 pb-tabbar md:p-8">
          <ShopPlanProvider shop={currentOrg?.name ?? ""} features={features} canAddProducts={mayAdd}>
            <BatchUploadProvider orgId={orgId} orgCode={currentOrg?.code ?? ""}>{children}</BatchUploadProvider>
          </ShopPlanProvider>
        </main>
      </div>
    </div>
  );
}
