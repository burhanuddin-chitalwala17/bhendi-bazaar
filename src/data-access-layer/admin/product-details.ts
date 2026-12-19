import { pricingForForm } from "@server/catalog/product-pricing.types";
import { toOnSale } from "@server/catalog/product.visibility";
import type { productsService } from "@server/catalog/admin.product.service";
import type { ProductDetails } from "@/components/product/console/types";
import type { ProductFlag } from "@/types/shared";
import { isRenderableImageUrl, renderableMedia } from "@server/catalog/image-paths";
import { toProductMediaDto } from "@server/catalog/media";
import { parseStoredFacts, parseStoredMeasurements } from "@server/listing/listing-facts";
import { asMarks } from "@server/catalog/suggestion-marks";
import { LOGO } from "@/lib/config";

/**
 * A product as the form opens it. A draft's unentered name, price, weight, description and category read as the form's
 * own empty values, never as defaults a person chose (listing-drafts R4); a product on sale is narrowed first.
 */
export function productDetails(
found: Awaited<ReturnType<typeof productsService.getProductById>>,
markdown: number | null,
): ProductDetails {
  const isDraft = found.putOnSaleAt === null;
  // A draft's unentered price, weight, description and category read as the form's empty values, never as defaults the shop chose.
  const product = isDraft ? found : toOnSale(found);
  if (!product) throw new Error("Product not found");
  const shown = pricingForForm({ price: product.price ?? 0, mrpPaise: product.mrpPaise, markdownPaise: markdown });
  return {
    id: product.id,
    slug: product.slug ?? "",
    name: product.name ?? "",
    description: product.description ?? "",
    // The form's two figures: MRP, and the sale price below it (never a campaign's resolved price, offers-hardening R3).
    price: shown.mrp,
    salePrice: shown.sale ?? undefined,
    currency: product.currency,
    category: product.category ?? { id: "", name: "" },
    tags: product.tags,
    flags: product.flags as ProductFlag[],
    sku: product.sku ?? undefined,
    mrpPaise: product.mrpPaise,
    barcode: product.barcode,
    keyFeatures: product.keyFeatures,
    // Only a draft holds marks: a product on sale had them emptied at Put on sale (D15).
    ...(isDraft ? { suggestionMarks: asMarks(found.suggestionMarks) } : {}),
    // The total across every location, active or not — admin truth (R9/D3).
    stock: product.stockLocations.reduce(
      (sum: number, row: { quantity: number }) => sum + row.quantity,
      0
    ),
    lowStockThreshold: product.lowStockThreshold,
    weight: product.weight ?? 0,
    // Read defensively: a malformed stored shape must not take down the form that would let
    // somebody fix it.
    productType: product.productType ?? null,
    kind: product.kind ?? null,
    familyId: product.familyId ?? null,
    brandId: product.brandId ?? null,
    facts: parseStoredFacts(product.facts) as ProductDetails["facts"],
    measurements: parseStoredMeasurements(product.measurements) as ProductDetails["measurements"],
    // Dead photos are dropped rather than shown: they cannot render, and saving the
    // edit form is then what clears them from the row — the re-upload remedy.
    media: renderableMedia((product.media ?? []).map(toProductMediaDto)),
    version: product.version,
    lastEditedAt: product.lastEditedAt,
    lastEditedBy: product.lastEditedBy?.name ?? null,
    teamEditedAt: product.teamEditedAt,
    archivedAt: product.archivedAt,
    thumbnail: isRenderableImageUrl(product.thumbnail ?? "") ? (product.thumbnail as string) : LOGO.ICON,
    org: {
      id: product.org.id,
      name: product.org.name,
      code: product.org.code,
      handle: "a-shop",
    },
    stockLocations: (product.stockLocations ?? []).map(
      (row: { orgAddressId: string; quantity: number; orgAddress: { name: string; isActive?: boolean; address?: { city: string; pincode: string } } }) => ({
        orgAddressId: row.orgAddressId,
        locationName: row.orgAddress.name,
        city: row.orgAddress.address?.city ?? "",
        pincode: row.orgAddress.address?.pincode ?? "",
        isActive: row.orgAddress.isActive ?? true,
        quantity: row.quantity,
      })
    ),
    createdAt: product.createdAt,
    isDraft,
    draftStep: isDraft ? product.draftStep : null,
  };
}
