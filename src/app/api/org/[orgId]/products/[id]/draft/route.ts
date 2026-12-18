/**
 * PATCH  /api/org/[orgId]/products/[id]/draft — an autosave: the fields that changed, on the version the device holds.
 * DELETE /api/org/[orgId]/products/[id]/draft — remove the draft; its photos stay in the library (listing-drafts D11, Q3).
 */
import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { productsService } from "@server/catalog/admin.product.service";
import { productDraftSaveSchema } from "@/lib/validation/schemas/product-draft.schema";

export const PATCH = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const body = productDraftSaveSchema.parse(await request.json());
  return NextResponse.json(await productsService.saveDraft(params.id, scope.orgId, body, { userId: scope.userId, team: false }));
});

export const DELETE = withOrg<{ orgId: string; id: string }>(async (_request, scope, params) => {
  return NextResponse.json(await productsService.removeDraft(params.id, scope.orgId));
});
