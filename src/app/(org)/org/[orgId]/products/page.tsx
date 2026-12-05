import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { adminProductsDAL } from "@/data-access-layer/admin/products.dal";
import { adminCategoriesDAL } from "@/data-access-layer/admin/categories.dal";
import { orgChannelSummaryDAL } from "@/data-access-layer/org/channel-summary.dal";
import { ProductsContainer } from "@/components/product/console/productsList";
import { ProductsTableSkeleton } from "@/components/product/console/productsList/components/ProductsTableSkeleton";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { orgAddressService } from "@server/catalog/org.address.service";
import { channelConnectionService } from "@server/channels/channel-connection.service";
import { CARD_STATE, isMarketplaceChannel, type ChannelsOverviewDTO } from "@server/channels/channel-connection.types";
import { BulkEntryMenu } from "@/components/channel/bulk-entry-menu";
import { bulkEntryChannels } from "@/components/channel/bulk-steps";
import type { BulkMarketplace } from "@/components/product/console/bulk/BulkActionDialog";
import { PRODUCT_SHELVES, type ProductShelf } from "@server/catalog/product.visibility";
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

/**
 * A query string is caller-controlled, so the shelf is matched against the closed set
 * rather than cast into it — an unknown value falls back to available (Invariant 4).
 */
const shelfFrom = (value: string | undefined): ProductShelf =>
  PRODUCT_SHELVES.find((shelf) => shelf === value) ?? "available";

export default async function OrgProductsPage({
  params,
  searchParams,
}: PageProps) {
  const { orgId } = await params;
  // One read for the header's entry and the list's marketplaces; neither waits for the other.
  const connections = channelConnectionService.overview(orgId);

  return (
    <div className="space-y-6">
      <PageHeader
        help="products"
        title={SHOP_PRODUCTS_COPY.title}
        description={SHOP_PRODUCTS_COPY.description}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href={ROUTES.org.bulkProducts(orgId)} prefetch={false}>
                <Icon name="upload" size="sm" />
                {SHOP_PRODUCTS_COPY.addMany}
              </Link>
            </Button>
            <Suspense fallback={null}>
              <BulkEntry orgId={orgId} connections={connections} />
            </Suspense>
            <Button asChild>
              <Link href={ROUTES.org.newProduct(orgId)} prefetch={false}>
                <Icon name="add" size="sm" />
                {SHOP_PRODUCTS_COPY.add}
              </Link>
            </Button>
          </>
        }
      />

      <Suspense fallback={<ProductsTableSkeleton />}>
        <OrgProductsData orgId={orgId} searchParams={searchParams} connections={connections} />
      </Suspense>
    </div>
  );
}

/** bulk-publish's way in from Products (Q8): the channels whose card offers the bulk page. */
async function BulkEntry({ orgId, connections }: { orgId: string; connections: Promise<ChannelsOverviewDTO> }) {
  return <BulkEntryMenu orgId={orgId} channels={bulkEntryChannels(await connections)} />;
}

async function OrgProductsData({
  orgId,
  searchParams,
  connections: connectionsRead,
}: {
  orgId: string;
  searchParams: PageProps["searchParams"];
  connections: Promise<ChannelsOverviewDTO>;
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
    shelf: shelfFrom(params.shelf),
    wishlistedOnly: params.wishlisted === "true" ? true : undefined,
    notReadyOn: parseNotReadyOn(params.channel),
  };

  const [productsData, stats, categoryList, channels, locations, connections] = await Promise.all([
    adminProductsDAL.getProducts(filters),
    adminProductsDAL.getStats(orgId),
    adminCategoriesDAL.getCategories(),
    // Empty, and so silent, for a shop that sells nowhere else — which is most of them.
    orgChannelSummaryDAL.forOrg(orgId),
    orgAddressService.listLocations(orgId),
    connectionsRead,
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
      />
    </div>
  );
}
