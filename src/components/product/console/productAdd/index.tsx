// components/admin/products/productAdd/index.tsx

"use client";

import type { BrandDto } from "@server/catalog/brand.types";
import type { UploadEndpoints } from "@/lib/image/upload-endpoints";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BackToChat } from "@/components/listing/chat/BackToChat";
import { Icon } from "@/components/ui/icon";
import { toast } from "sonner";
import { ProductForm } from "@/components/shared/forms/product";
import { useProducts } from "../useProducts";
import { useProductsBasePath } from "@/components/product/console/useProductsBasePath";
import type { OrgSummary } from "@/domain/org";
import type { LocationOption } from "@/components/shared/forms/product/ProductOrgShippingFields";
import type {
  ProductCopyOption,
  ProductCopySource,
} from "@server/catalog/admin.product.types";
import { CopyFromPicker } from "./CopyFromPicker";
import { CarryOnNotice } from "@/components/shared/forms/product/CarryOnNotice";

import { PageHeader } from "@/components/shared/page-shell";
import type { PortalNavKey } from "@/components/layout/portal-nav";
import type { ProductTypeRecord } from "@server/listing/product-type.types";
import { ROUTES } from "@server/shared/routes";
import { PRODUCT_CONSOLE_COPY } from "../console-copy";
import { PRODUCT_ADD_HEADER_COPY } from "@/components/product/console/console-copy";
interface ProductAddContainerProps {
  /** The shop portal's "?" key; the admin console passes none. */
  help?: PortalNavKey;
  categories: {
    id: string;
    name: string;
    parentId?: string | null;
    shotList?: unknown;
    productType?: unknown;
  }[];
  /** The question sets and the answers for the category rendered with — read by the page. */
  productTypes?: ProductTypeRecord[];
  listingValues?: Record<string, Array<{ key: string; label: string; orgId: string | null }>>;
  families?: Array<{ id: string; name: string }>;
  /** The shop's brands, for the Brand picker and what each fills (A4). */
  brands?: BrandDto[];
  /** The shop's own country of origin, for a product whose brand names none (A4). */
  shopCountry?: string | null;
  orgs: OrgSummary[];
  locations: LocationOption[];
  /** The product this one is being copied from, already scoped to the org. */
  copySource?: ProductCopySource | null;
  /** The org's products offered in the "Copy from" picker. */
  copyOptions?: ProductCopyOption[];
  /** The presign route for image uploads; the org portal passes its member-guarded one. */
  uploadEndpoints?: UploadEndpoints;
  /** The shop has turned on at least one channel besides its store, so readiness has something to say. */
  sellsElsewhere?: boolean;
  /** Opened from Home's setup list: a saved product goes back there (own-store onboarding D8). */
  returnTo?: string | null;
  /** The Bhendi Bazaar team adding for this shop (product-form R10). */
  team?: { shopName: string };
}

export function ProductAddContainer({
  categories,
  productTypes,
  listingValues,
  families,
  brands,
  shopCountry = null,
  orgs,
  locations,
  copySource,
  copyOptions = [],
  uploadEndpoints,
  sellsElsewhere = false,
  returnTo = null,
  team,
  help,
}: ProductAddContainerProps) {
  const router = useRouter();
  // The first change makes the draft; from then Back to chat opens that product's chat (listing-chat D10).
  const [madeId, setMadeId] = useState<string | null>(null);
  const productsBasePath = useProductsBasePath();

  const { isLoading } = useProducts();

  /**
   * A new product is a draft and saves as it goes (listing-drafts D17), so nothing is submitted here. Put on sale
   * reaches the shop's success screen; the team is sent to the product it made, and Home's setup list is sent back
   * to Home, where the "Product added" toast now fires (R18).
   */
  const submit = async () => undefined;
  const sold = (product: { id: string }) => {
    if (team) {
      toast.success(PRODUCT_CONSOLE_COPY.toast.teamSaved(team.shopName));
      router.push(ROUTES.admin.product(product.id));
    } else if (returnTo) router.push(returnTo);
  };

  const handleCancel = () => {
    router.push(productsBasePath);
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        help={help}
        breadcrumb={{ href: productsBasePath, label: PRODUCT_ADD_HEADER_COPY.parent }}
        title={team ? PRODUCT_ADD_HEADER_COPY.teamTitle : PRODUCT_ADD_HEADER_COPY.title}
        actions={
          <>
            {copyOptions.length > 0 && (
              <CopyFromPicker
                options={copyOptions}
                selectedId={copySource?.id}
                newProductPath={`${productsBasePath}/new?view=form`}
              />
            )}
            {!team && !copySource && orgs[0] && <BackToChat orgId={orgs[0].id} productId={madeId} team={false} />}
          </>
        }
      />

      {/* A product kept on this device from before drafts is offered once, here and on the list (ux.md S8). */}
      {!team && <CarryOnNotice />}
      {copySource && (
        <p className="flex items-start gap-2 text-caption text-muted-foreground">
          <Icon name="copy" className="mt-0.5" />
          <span>
            {PRODUCT_CONSOLE_COPY.add.copiedFrom} <strong>{copySource.name}</strong> {PRODUCT_CONSOLE_COPY.add.copiedWhat}
          </span>
        </p>
      )}

      <ProductForm
        key={copySource?.id ?? "blank"}
        copySource={copySource}
        categories={categories}
        productTypes={productTypes}
        listingValues={listingValues}
        families={families}
        brands={brands}
        shopCountry={shopCountry}
        orgs={orgs}
        locations={locations}
        onSubmit={submit}
        onSold={sold}
        onDraftMade={setMadeId}
        onCancel={handleCancel}
        isSubmitting={isLoading}
        readOnly={false}
        uploadEndpoints={uploadEndpoints}
        sellsElsewhere={sellsElsewhere}
        team={team}
      />
    </div>
  );
}
