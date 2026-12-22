// components/admin/products/productAdd/index.tsx

"use client";

import type { BrandDto } from "@server/catalog/brand.types";
import type { UploadEndpoints } from "@/lib/image/upload-endpoints";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ROUTES } from "@server/shared/routes";
import { Icon } from "@/components/ui/icon";
import { ProductForm } from "@/components/shared/forms/product";
import { useProducts } from "../useProducts";
import type { ProductDetails } from "../types";
import { useProductsBasePath } from "@/components/product/console/useProductsBasePath";
import type { OrgSummary } from "@/domain/org";
import type { LocationOption } from "@/components/shared/forms/product/ProductOrgShippingFields";
import type { ProductTypeRecord } from "@server/listing/product-type.types";

import { PageHeader } from "@/components/shared/page-shell";
import type { PortalNavKey } from "@/components/layout/portal-nav";
import { BackToChat } from "@/components/listing/chat/BackToChat";
import type { DraftStep } from "@server/catalog/product-draft.types";
import { PRODUCT_CONSOLE_COPY, PRODUCT_EDIT_HEADER_COPY } from "@/components/product/console/console-copy";
interface ProductEditContainerProps {
  /** The shop portal's "?" key; the admin console passes none. */
  help?: PortalNavKey;
  product: ProductDetails;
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
  brands?: BrandDto[];
  /** The shop's own country of origin, for a product whose brand names none (A4). */
  shopCountry?: string | null;
  orgs: OrgSummary[];
  locations: LocationOption[];
  /** The presign route for image uploads; the org portal passes its member-guarded one. */
  uploadEndpoints?: UploadEndpoints;
  /** The shop sells on another channel, so the Details card carries what it would ask (R5, R7). */
  sellsElsewhere?: boolean;
  /** The Bhendi Bazaar team editing for this shop (product-form R10). */
  team?: { shopName: string };
  /** Where "Back" goes; the team returns to the product, the shop to its list. */
  backHref?: string;
  /** Opened from another screen: a save goes back to `backHref` (navigation-flows Q8). */
  returnOnSave?: boolean;
  /** Names the way back when the page knows better than "Back": "Back to batch" from the queue (bulk-photo-drop R9). */
  backLabel?: string;
  /** The chat's Switch to form: open at the step holding its open question (listing-chat C10). */
  openAt?: DraftStep;
  /** The shop this product belongs to, for Back to chat. */
  chatOrgId?: string;
}

export function ProductEditContainer({
  product,
  categories,
  productTypes,
  listingValues,
  families,
  brands,
  shopCountry = null,
  orgs,
  locations,
  uploadEndpoints,
  sellsElsewhere = false,
  team,
  backHref,
  returnOnSave = false,
  backLabel,
  openAt,
  chatOrgId,
  help,
}: ProductEditContainerProps) {
  const router = useRouter();
  const productsBasePath = useProductsBasePath();
  const { updateProduct, isLoading, error, successMessage } = useProducts({ stayAfterUpdate: true });
  // A draft is made on sale by the form's own Put on sale, and the team and Home's list are sent on from there (listing-drafts D17).
  const sold = () => {
    if (team) {
      toast.success(PRODUCT_CONSOLE_COPY.toast.teamSaved(team.shopName));
      router.push(ROUTES.admin.product(product.id));
    }
  };

  const back = backHref ?? productsBasePath;
  const handleCancel = () => {
    router.push(back);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        help={help}
        breadcrumb={{ href: back, label: backLabel ?? (returnOnSave ? PRODUCT_EDIT_HEADER_COPY.parentOpener : team ? PRODUCT_EDIT_HEADER_COPY.parentTeam : PRODUCT_EDIT_HEADER_COPY.parent) }}
        title={product.isDraft ? PRODUCT_EDIT_HEADER_COPY.draftTitle(product.name) : PRODUCT_EDIT_HEADER_COPY.title(product.name)}
        actions={chatOrgId && !Boolean(product.archivedAt) ? <BackToChat orgId={chatOrgId} productId={product.id} team={!!team} /> : undefined}
      />

      {/* Messages */}
      {error && (
        <div className="bg-destructive/10 border border-destructive/30 text-destructive px-4 py-3 rounded-lg flex items-start gap-3">
          <Icon name="error" size="md" className="mt-0.5" />
          <p>{error}</p>
        </div>
      )}
      {successMessage && (
        <div className="bg-success/10 border border-success/30 text-success px-4 py-3 rounded-lg flex items-start gap-3">
          <Icon name="success" size="md" className="mt-0.5" />
          <p>{successMessage}</p>
        </div>
      )}

      <ProductForm
        product={product}
        categories={categories}
        productTypes={productTypes}
        listingValues={listingValues}
        families={families}
        brands={brands}
          shopCountry={shopCountry}
        orgs={orgs}
        locations={locations}
        onSubmit={updateProduct}
        onSold={sold}
        returnTo={returnOnSave ? back : undefined}
        onCancel={handleCancel}
        isSubmitting={isLoading}
        readOnly={false}
        uploadEndpoints={uploadEndpoints}
        sellsElsewhere={sellsElsewhere}
        team={team}
        openAt={openAt}
      />
    </div>
  );
}
