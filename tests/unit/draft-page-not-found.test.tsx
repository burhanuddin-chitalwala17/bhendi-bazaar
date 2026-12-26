/** listing-drafts S6 Terminal error: an id that is not this shop's draft is a real 404, never an empty 200. */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { NotFoundError } from "@server/shared/domain-error";

const h = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/data-access-layer/admin/products.dal", () => ({ adminProductsDAL: { getEditableById: h.read } }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useParams: () => ({ orgId: "org-1" }),
}));

const { default: OrgProductViewPage } = await import("@/app/(org)/org/[orgId]/products/[id]/page");
const { default: ProductNotFound } = await import("@/app/(org)/org/[orgId]/products/[id]/not-found");

const params = (orgId: string, id: string) => ({ params: Promise.resolve({ orgId, id }) });

describe("a product page for an id that is not this shop's (S6)", () => {
  it("S6: an unknown id is a 404", async () => {
    h.read.mockRejectedValue(new NotFoundError("Product"));
    await expect(OrgProductViewPage(params("org-1", "nope"))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("S6: another shop's id is a 404 too, never its page", async () => {
    h.read.mockResolvedValue({ id: "d-9", isDraft: true, org: { id: "org-2" } });
    await expect(OrgProductViewPage(params("org-1", "d-9"))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("S6: the 404 says 'This product no longer exists.' with a way back to this shop's products", () => {
    render(<ProductNotFound />);
    expect(screen.getByText("This product no longer exists.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to products" })).toHaveAttribute("href", "/org/org-1/products");
  });
});
