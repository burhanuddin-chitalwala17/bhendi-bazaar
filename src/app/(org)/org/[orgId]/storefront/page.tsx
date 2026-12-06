import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { notFound } from "next/navigation";

import { PageHeader, PageShell } from "@/components/shared/page-shell";
import { StorefrontEditor } from "@/components/org/storefront-editor";
import { StorefrontBannersManager } from "@/components/org/storefront-banners-manager";
import { BrandPageStanding } from "@/components/org/brand-page-standing";
import { storefrontDAL } from "@/data-access-layer/storefront.dal";
import { requireOrgMember } from "@/lib/org-auth";
import { storefrontService } from "@server/catalog/storefront.service";
import { LOOK_COPY } from "@/components/org/look/look-copy";
import { TopPhotosCard } from "@/components/org/look/top-photos-card";
import { ORG_PAGES_COPY } from "@/components/org/pages-copy";
import { ROUTES } from "@server/shared/routes";

/**
 * Where an org composes its own shop (storefront-branding R1).
 *
 * Membership is established by the [orgId] layout; this page still scopes its own read
 * through the same orgId, because the layout proves who you are and not what a query
 * may return.
 */
export default async function OrgStorefrontPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  await requireOrgMember(orgId);

  const [settings, banners] = await Promise.all([
    storefrontService.getSettings(orgId).catch(() => null),
    storefrontService.listBanners(orgId),
  ]);
  if (!settings) notFound();

  // The shop's own page, read exactly as a buyer's would be, so the panel below reports what
  // is actually served rather than a second opinion assembled from the settings row.
  const page = await storefrontDAL.getBrandPage(settings.handle);

  return (
    <PageShell width="form">
      <PageHeader
        help="storefront"
        title={ORG_PAGES_COPY.shopPageTitle}
        description={ORG_PAGES_COPY.shopPageDescription}
      />
      {/* ux.md journey 1: the Shop tab's way into the look picker. */}
      <Link
        prefetch={false}
        href={ROUTES.org.storefrontLook(orgId)}
        className="flex min-h-14 items-center gap-3 rounded-card border border-border bg-card p-4 transition-colors hover:bg-muted/60"
      >
        <Icon name="palette" size="md" tone="primary" />
        <span className="min-w-0 flex-1 font-medium text-foreground">{LOOK_COPY.title}</span>
        <Icon name="next" size="sm" tone="muted" />
      </Link>
      <TopPhotosCard orgId={orgId} count={settings.heroImages.length} hasCover={Boolean(settings.heroUrl)} />
      <StorefrontBannersManager
        orgId={orgId}
        handle={settings.handle}
        banners={banners}
      />
      {page && <BrandPageStanding page={page} orgId={orgId} />}
      {/* Keyed on the version: a save from the photos sheet moves it, and a stale editor would be refused. */}
      <StorefrontEditor
        key={settings.updatedAt}
        orgId={orgId}
        settings={settings}
        oldAddressWorksUntil={
          storefrontService.previewChange(settings.handle).oldAddressWorksUntil
        }
      />
    </PageShell>
  );
}
