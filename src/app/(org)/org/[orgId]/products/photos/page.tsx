import type { Metadata } from "next";
import { requireOrgMember } from "@/lib/org-auth";
import { batchDAL } from "@/data-access-layer/org/batch.dal";
import { PageHeader } from "@/components/shared/page-shell";
import { BatchScreen } from "@/components/listing/bulk/BatchScreen";
import { BULK_COPY } from "@/components/listing/bulk/bulk-copy";
import { ROUTES } from "@server/shared/routes";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";

export const metadata: Metadata = {
  title: ORG_PAGE_TITLES.bulkPhotos,
  robots: { index: false, follow: false },
};

/** Add many products from photos: the shop's open batch at its stage (bulk-photo-drop Q12, D13). */
export default async function OrgBulkPhotosPage({ params, searchParams }: { params: Promise<{ orgId: string }>; searchParams: Promise<{ row?: string | string[] }> }) {
  const { orgId } = await params;
  const { row } = await searchParams;
  const scope = await requireOrgMember(orgId);
  const [batch, locations] = await Promise.all([batchDAL.open(scope.orgId), batchDAL.locations(scope.orgId)]);

  return (
    <div className="space-y-6">
      <PageHeader help="products" back={{ href: ROUTES.org.products(orgId), label: BULK_COPY.backToProducts }} title={BULK_COPY.title} />
      <BatchScreen orgId={scope.orgId} initial={batch} locations={locations} scrollTo={typeof row === "string" ? row : null} />
    </div>
  );
}
