import { Suspense } from "react";

import { CategoryArches } from "@/components/category/category-arches";
import { HEROES_FIRST_PAGE, HeroProductsGrid } from "@/components/home/hero-products-grid";
import { HomeHero } from "@/components/home/home-hero";
import { OffersStrip, OFFERS_IN_STRIP } from "@/components/home/offers-strip";
import { TrustRow } from "@/components/home/trust-row";
import { SkeletonProductGrid } from "@/components/shared/product-grid";
import { PaginatedProductGrid } from "@/components/shared/paginated-product-grid";
import { SectionHeader } from "@/components/shared/SectionHeader";

import { bannersDAL } from "@/data-access-layer/banners.dal";
import { categoriesDAL } from "@/data-access-layer/categories.dal";
import { productsDAL } from "@/data-access-layer/products.dal";
import { PRODUCT_PAGE_SIZE } from "@/lib/product-paging";
import { APP_DESCRIPTION, APP_NAME, BRAND_PROFILES } from "@/lib/config";
import { JsonLd } from "@/components/shared/JsonLd";
import { organizationJsonLd, websiteJsonLd } from "@/lib/structured-data";
import { appUrl } from "@server/shared/app-url";
import { HOME_PAGE_COPY } from "./home-page-copy";
import { ROUTES } from "@server/shared/routes";

function isTopLevel(category: { parentId: string | null }) {
  return category.parentId === null;
}

/** Top-level categories in the order the admin set. */
function byAdminOrder(a: { order: number }, b: { order: number }) {
  return a.order - b.order;
}

export default async function HomePage() {
  // Independent reads, together. The whole category tree because home has no ancestor to descend from.
  const [banners, offers, lanes] = await Promise.all([
    bannersDAL.getActiveBanners(),
    // One more than the strip shows: the extra row says whether to offer the rest.
    productsDAL.getOfferProducts(OFFERS_IN_STRIP + 1),
    categoriesDAL.getDescendants(null),
  ]);

  const topLevel = lanes.filter(isTopLevel).sort(byAdminOrder);

  return (
    <div className="space-y-8 md:space-y-12">
      <JsonLd data={[organizationJsonLd(appUrl(), BRAND_PROFILES), websiteJsonLd(appUrl())]} />
      <h1 className="sr-only">
        {APP_NAME} — {APP_DESCRIPTION}
      </h1>
      <HomeHero banners={banners} />
      <CategoryArches categories={topLevel} />
      <OffersStrip
        offers={offers.slice(0, OFFERS_IN_STRIP)}
        viewAll={offers.length > OFFERS_IN_STRIP ? { href: ROUTES.offers, label: HOME_PAGE_COPY.offersMore } : undefined}
      />
      {/* Below the fold: streamed, so the hero paints without waiting for either grid. */}
      <Suspense fallback={<SkeletonProductGrid count={HEROES_FIRST_PAGE} />}>
        <Heroes />
      </Suspense>
      <Suspense fallback={<SkeletonProductGrid count={PRODUCT_PAGE_SIZE} />}>
        <AllProducts />
      </Suspense>
      <TrustRow />
    </div>
  );
}

async function AllProducts() {
  // Every shop's listing, newest first; the rest load through /api/products as the shopper scrolls.
  const [{ products, done }, total] = await Promise.all([
    productsDAL.getPage({}, { limit: PRODUCT_PAGE_SIZE }),
    productsDAL.countListing({}),
  ]);
  if (products.length === 0) return null;
  return (
    <section className="space-y-4">
      <SectionHeader
        title={HOME_PAGE_COPY.allTitle}
        description={HOME_PAGE_COPY.allDescription}
        action={{ label: HOME_PAGE_COPY.allAction, href: ROUTES.shopAll }}
      />
      <PaginatedProductGrid initial={products} initiallyDone={done} query={{}} total={total} emptyLabel={HOME_PAGE_COPY.allShownLabel} />
    </section>
  );
}

async function Heroes() {
  const heroes = await productsDAL.getPage({ heroOnly: true }, { limit: HEROES_FIRST_PAGE });
  return <HeroProductsGrid heroes={heroes.products} done={heroes.done} />;
}
