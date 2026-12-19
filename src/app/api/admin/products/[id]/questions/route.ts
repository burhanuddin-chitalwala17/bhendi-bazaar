/** GET /api/admin/products/[id]/questions — the team's twin of what buyers will still ask, for the product's own shop (ai-listing-assist Q37). */
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import { toErrorResponse } from "@/lib/api-error-response";
import { NotFoundError } from "@server/shared/domain-error";
import { productService } from "@server/catalog/product.service";
import { listingQuestionsService } from "@server/listing/listing-questions.service";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePlatformAdmin();
    const { id } = await params;
    const orgId = await productService.ownerOf(id);
    if (!orgId) throw new NotFoundError("Product not found");
    return NextResponse.json(await listingQuestionsService.forProduct(orgId, id));
  } catch (error) {
    return toErrorResponse(error, "Couldn't read the questions just now.");
  }
}
