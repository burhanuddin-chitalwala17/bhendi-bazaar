import { orgUploadEndpoints } from "@/lib/image/upload-endpoints";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { adminProductsDAL } from "@/data-access-layer/admin/products.dal";
import { ProductEditContainer } from "@/components/product/console/productEdit";
import { LoadingSkeleton } from "@/components/shared/states/LoadingSkeleton";
import { adminCategoriesDAL } from "@/data-access-layer/admin/categories.dal";
import { adminProductTypesDAL } from "@/data-access-layer/admin/product-types.dal";
import { productFamilyService } from "@server/listing/product-family.service";
import type { AdminCategory } from "@/domain/admin";
import { orgAddressService } from "@server/catalog/org.address.service";
import { orgChannelService } from "@server/listing/org-channel.service";
import { brandService } from "@server/catalog/brand.service";
import { orgListingDefaultsService } from "@server/listing/org-listing-defaults.service";

import { ChannelCompletenessStrip } from "@/components/channel/channel-completeness-strip";
import { productCompletenessDAL } from "@/data-access-layer/org/product-completeness.dal";
import { PageShell } from "@/components/shared/page-shell";
import { safeReturnPath } from "@/lib/safe-callback-url";
import { ROUTES } from "@server/shared/routes";
import { batchDAL } from "@/data-access-layer/org/batch.dal";
import { BATCH_FROM, backFromBatch } from "@/components/listing/bulk/batch-links";
import { askedStep } from "@/components/listing/chat/chat-steps";
import { BULK_COPY } from "@/components/listing/bulk/bulk-copy";
export default async function OrgEditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; id: string }>;
  searchParams: Promise<{ from?: string | string[]; row?: string | string[]; step?: string | string[] }>;
}) {
  const { orgId, id } = await params;
  const { from, row, step } = await searchParams;
  // Opened from another screen (a listing's Fix), Back and Save return there (navigation-flows R2–R4).
  const productsHref = ROUTES.org.products(orgId);
  // From the batch's queue: Back returns to the same row while the batch is open, and reads "Back to products" once it has
  // finished (bulk-photo-drop R9, B4 Stale). `from` is matched against a constant, never read as a path.
  const batchBack = backFromBatch(orgId, from, row, id, from === BATCH_FROM ? (await batchDAL.line(orgId)) !== null : false);
  const returnTo = batchBack?.href ?? safeReturnPath(from, productsHref);
  const opener = returnTo === productsHref ? undefined : returnTo;
  // A draft opens here too, in the same five steps (listing-drafts U10); its own page and list are U11's.
  const product = await adminProductsDAL.getEditableById(id);
  if (!product || product.org.id !== orgId) notFound();

  const categories = (await adminCategoriesDAL.getCategories()).categories.map(
    (c: AdminCategory) => ({
      id: c.id,
      name: c.name,
      parentId: c.parentId,
      shotList: c.shotList,
      // Carried so the form resolves this product's questions the same way the server does.
      productType: c.productType,
    }),
  );

  // The question sets, and the answers for the category this product is already in — so the
  // form opens with filled dropdowns rather than empty ones. Changing the category fetches the
  // rest ([ADR-0034]).
  const [productTypes, listingValues, familyRows, channels, brands, formTypes, completeness, listingDefaults] = await Promise.all([
    adminProductTypesDAL.getProductTypes(),
    adminProductTypesDAL.getValuesForCategory(product.category?.id ?? null, categories, orgId),
    productFamilyService.list(orgId),
    orgChannelService.list(orgId),
    brandService.list(orgId),
    adminProductTypesDAL.getFormTypes(orgId),
    productCompletenessDAL.forProduct(id),
    orgListingDefaultsService.get(orgId),
  ]);
  const families = familyRows.map((family) => ({ id: family.id, name: family.name }));

  // The product's own org, so the form cannot reassign ownership.
  const orgs = [product.org];

  // Active locations, plus any inactive one that still holds this product's stock —
  // hiding it would silently zero the row on the next save.
  const held = new Set(product.stockLocations.map((row) => row.orgAddressId));
  const locations = (await orgAddressService.listLocations(orgId))
    .filter((location) => location.isActive || held.has(location.id))
    .map((location) => ({
      id: location.id,
      name: location.name,
      city: location.city,
      pincode: location.pincode,
      isActive: location.isActive,
    }));

  return (
    <PageShell>
      <ChannelCompletenessStrip states={completeness} />
      <Suspense fallback={<LoadingSkeleton />}>
        <ProductEditContainer
          help="products"
          product={product}
          categories={categories}
          productTypes={formTypes}
          listingValues={listingValues}
          families={families}
          brands={brands}
          shopCountry={listingDefaults.countryOfOrigin}
          orgs={orgs}
          locations={locations}
          uploadEndpoints={orgUploadEndpoints(orgId)}
          sellsElsewhere={channels.some((channel) => channel.enabled)}
          chatOrgId={orgId}
          openAt={askedStep(step) ?? undefined}
          backHref={opener}
          returnOnSave={Boolean(opener)}
          backLabel={batchBack ? (batchBack.toBatch ? BULK_COPY.backToBatch : BULK_COPY.queue.backToProducts) : undefined}
        />
      </Suspense>
    </PageShell>
  );
}
