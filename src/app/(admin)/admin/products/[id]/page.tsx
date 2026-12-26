import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import { notFound, redirect } from "next/navigation";
import { NotFoundError } from "@server/shared/domain-error";
import { ProductsView } from "@/components/product/console/ProductsView";
import { adminProductsDAL } from "@/data-access-layer/admin/products.dal";
import { ADMIN_PRODUCTS_COPY } from "../products-copy";
import { WhereSelling } from "@/components/channel/WhereSelling";
import { adminWhereSellingDAL } from "@/data-access-layer/admin/where-selling.dal";
import { ROUTES } from "@server/shared/routes";

async function getProduct(id: string) {
  // A draft is read as the form reads it; the support view of one is the team's own form (listing-drafts S9).
  const product = await adminProductsDAL.getEditableById(id).catch((error: unknown) => {
    if (error instanceof NotFoundError) return null;
    throw error;
  });

  if (!product) {
    notFound();
  }
  if (product.isDraft) redirect(ROUTES.admin.editProduct(id));

  return product;
}

export default async function ProductViewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const product = await getProduct(id);
  // Only a product on sale sells anywhere: a draft was redirected above, an archived one shows nothing.
  const selling = product.archivedAt ? null : await adminWhereSellingDAL.forProduct(id);
  return (
    <>
      {/* The team fixes a shop's product in the shop's own form, on record (product-form R10, Q12). */}
      <div className="mb-4 flex flex-wrap items-center justify-end gap-3">
        {product.teamEditedAt && (
          <span className="text-small text-muted-foreground">
            {ADMIN_PRODUCTS_COPY.teamEdited(formatDate(product.teamEditedAt, { day: "numeric", month: "short" }))}
          </span>
        )}
        <Button asChild>
          <Link href={ROUTES.admin.editProduct(id)} prefetch={false}>{ADMIN_PRODUCTS_COPY.editForShop}</Link>
        </Button>
      </div>
      <ProductsView
        product={product}
        category={product.category}
        org={product.org}
        canEdit={false}
      />
      {/* The team adds a marketplace for the shop, and says why (sale-preview Q18). */}
      {selling && (
        <div className="mt-6">
          <WhereSelling orgId={product.org.id} productId={id} productName={product.name} places={selling.places} refusals={selling.refusals} details={null} team />
        </div>
      )}
    </>
  );
}
