/**
 * GET  /api/org/[orgId]/products - this org's products
 * A product is made as a draft, at `…/products/drafts`, and put on sale at `…/[id]/put-on-sale`; the create-onto-sale
 * POST left in release N+1 (listing-drafts Q23).
 */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { productsService } from "@server/catalog/admin.product.service";
import { resolvePageNumber, resolvePageSize } from "@server/shared/pagination";

export const GET = withOrg(async (request, scope) => {
  const { searchParams } = new URL(request.url);

  // Every filter is the caller's; `orgId` is not. It comes from the membership the
  // wrapper verified, so a query string cannot widen the result set.
  const products = await productsService.getProducts({
    orgId: scope.orgId,
    search: searchParams.get("search") || undefined,
    categoryId: searchParams.get("category") || undefined,
    page: resolvePageNumber(searchParams.get("page")),
    limit: resolvePageSize(searchParams.get("limit")),
  });

  return NextResponse.json(products);
});
