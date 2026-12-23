import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { adminProductsDAL } from "@/data-access-layer/admin/products.dal";
import { adminCategoriesDAL } from "@/data-access-layer/admin/categories.dal";
import { batchDAL } from "@/data-access-layer/org/batch.dal";
import { orgChannelSummaryDAL } from "@/data-access-layer/org/channel-summary.dal";
import { ProductsContainer } from "@/components/product/console/productsList";
import { ProductsTableSkeleton } from "@/components/product/console/productsList/components/ProductsTableSkeleton";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { orgAddressService } from "@server/catalog/org.address.service";
import { channelConnectionService } from "@server/channels/channel-connection.service";
import { CARD_STATE, isMarketplaceChannel } from "@server/channels/channel-connection.types";
import type { BulkMarketplace } from "@/components/product/console/bulk/BulkActionDialog";
import { shelfFromQuery } from "@server/catalog/product.visibility";
import { parseNotReadyOn } from "@/lib/validation/schemas/product-list.schema";
import { resolvePageNumber, resolvePageSize } from "@server/shared/pagination";
import { PageHeader } from "@/components/shared/page-shell";
import { SHOP_PRODUCTS_COPY } from "@/components/org/products-copy";
import { ROUTES } from "@server/shared/routes";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";

export const metadata: Metadata = {
  title: ORG_PAGE_TITLES.products,
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ orgId: string }>;
  searchParams: Promise<{
    page?: string;
    limit?: string;
    search?: string;
    category?: string;
    sort?: string;
    order?: "asc" | "desc";
    lowStock?: string;
    outOfStock?: string;
    shelf?: string;
    wishlisted?: string;
    channel?: string;
  }>;
}

export default async function OrgProductsPage({
  params,
  searchParams,
}: PageProps) {
  const { orgId } = await params;

  return (
    <div className="space-y-6">
      <PageHeader
        help="products"
        title={SHOP_PRODUCTS_COPY.title}
        description={SHOP_PRODUCTS_COPY.description}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href={ROUTES.org.bulkPhotos(orgId)} prefetch={false}>
                <Icon name="photos" size="sm" />
                {SHOP_PRODUCTS_COPY.addMany}
              </Link>
            </Button>
            <Button asChild>
              <Link href={ROUTES.org.newProduct(orgId)} prefetch={false}>
                <Icon name="add" size="sm" />
                {SHOP_PRODUCTS_COPY.add}
              </Link>
            </Button>
          </>
        }
      />

      <Button asChild variant="link" size="sm" className="-mt-4 px-0">
        <Link href={ROUTES.org.bulkProducts(orgId)} prefetch={false}>{SHOP_PRODUCTS_COPY.uploadSheet}</Link>
      </Button>

      <Suspense fallback={<ProductsTableSkeleton />}>
        <OrgProductsData orgId={orgId} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function OrgProductsData({
  orgId,
  searchParams,
}: {
  orgId: string;
  searchParams: PageProps["searchParams"];
}) {
  const params = await searchParams;

  // `orgId` comes from the path, never the query string — a filter the caller controls
  // could otherwise widen this to another org's catalogue.
  const filters = {
    orgId,
    page: resolvePageNumber(params.page),
    limit: resolvePageSize(params.limit),
    search: params.search,
    categoryId: params.category,
    sortBy: params.sort as "name" | "createdAt" | "price" | "stock" | undefined,
    sortOrder: params.order,
    lowStock: params.lowStock === "true" ? true : undefined,
    outOfStock: params.outOfStock === "true" ? true : undefined,
    shelf: shelfFromQuery(params.shelf),
    wishlistedOnly: params.wishlisted === "true" ? true : undefined,
    notReadyOn: parseNotReadyOn(params.channel),
  };

  const [productsData, stats, categoryList, channels, locations, connections, batchLine] = await Promise.all([
    adminProductsDAL.getProducts(filters),
    adminProductsDAL.getStats(orgId),
    adminCategoriesDAL.getCategories(),
    // Empty, and so silent, for a shop that sells nowhere else — which is most of them.
    orgChannelSummaryDAL.forOrg(orgId),
    orgAddressService.listLocations(orgId),
    channelConnectionService.overview(orgId),
    // B9: the open batch's line sits above the Drafts rows only.
    filters.shelf === "drafts" ? batchDAL.line(orgId) : Promise.resolve(null),
  ]);
  // Only a marketplace that will take a send right now; the rest are Channels' to fix.
  const marketplaces: BulkMarketplace[] = connections.cards.flatMap((card) =>
    isMarketplaceChannel(card.channel) && (card.state === CARD_STATE.CONNECTED || card.state === CARD_STATE.RENEWAL_DUE)
      ? [{ channel: card.channel, label: card.label }]
      : [],
  );

  return (
    <div className="space-y-4">
      <ProductsContainer
        initialData={productsData}
        initialStats={stats}
        initialFilters={filters}
        categories={categoryList.categories}
        locations={locations.filter((l) => l.isActive).map((l) => ({ id: l.id, name: l.name }))}
        marketplaces={marketplaces}
        addHref={ROUTES.org.newProduct(orgId)}
        channelRows={channels}
        channelsHref={ROUTES.org.channels(orgId)}
        batchLine={batchLine}
      />
    </div>
  );
}
