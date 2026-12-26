/**
 * POST /api/org/[orgId]/products/drafts — a draft, made by the first change (listing-drafts D11, D13).
 * `copyFrom` starts it from one of the shop's own products. The org is the scope's, never the body's.
 */
import { NextResponse } from "next/server";
import { ADD_PRODUCT_ROLES, withOrg } from "@/lib/org-auth";
import { productsService } from "@server/catalog/admin.product.service";
import { productDraftCreateSchema } from "@/lib/validation/schemas/product-draft.schema";

export const POST = withOrg(async (request, scope) => {
  const body = productDraftCreateSchema.parse(await request.json());
  const draft = await productsService.createDraft(scope.orgId, body, { userId: scope.userId, team: false });
  return NextResponse.json(draft, { status: 201 });
}, { roles: ADD_PRODUCT_ROLES });
