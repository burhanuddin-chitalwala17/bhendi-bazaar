/** gap-fixes F1: the team's product page shows "Where it's selling" with the required reason box (sale-preview P7, Q18). */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ product: vi.fn(), selling: vi.fn() }));
vi.mock("@/data-access-layer/admin/products.dal", () => ({ adminProductsDAL: { getEditableById: h.product } }));
vi.mock("@/data-access-layer/admin/where-selling.dal", () => ({ adminWhereSellingDAL: { forProduct: h.selling } }));
vi.mock("@/components/product/console/ProductsView", () => ({ ProductsView: () => <div data-testid="view" /> }));
vi.mock("@/components/channel/AddMarketplace", async () => {
  const real = await vi.importActual<typeof import("@/components/channel/AddMarketplace")>("@/components/channel/AddMarketplace");
  return real;
});
vi.mock("@/components/subscriptions/plan-context", () => ({ useShopPlan: () => ({ shop: "Noor", features: { channels: true } }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: "unauthenticated" }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useParams: () => ({}),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
}));

const { default: AdminProductViewPage } = await import("@/app/(admin)/admin/products/[id]/page");
const { WhereSelling } = await import("@/components/channel/WhereSelling");

const params = { params: Promise.resolve({ id: "p-1" }) };
const onSale = { id: "p-1", name: "Abaya", isDraft: false, archivedAt: null, teamEditedAt: null, category: { id: "c", name: "C" }, org: { id: "org-1", name: "Noor" } };
const places = { productId: "p-1", marked: 0, feeds: [], marketplaces: [{ channel: "amazon", label: "Amazon", state: "ready", needs: [], moreNeeds: 0, status: null }] };

beforeEach(() => {
  h.product.mockReset();
  h.selling.mockReset();
  h.selling.mockResolvedValue({ places, refusals: {} });
});

describe("the team's product page (gap-fixes F1)", () => {
  it("F1: a product on sale shows Where it's selling with the required Why box", async () => {
    h.product.mockResolvedValue(onSale);
    render(await AdminProductViewPage(params));
    expect(screen.getByRole("region", { name: "Where it's selling" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Why \(the shop will read this\)/)).toBeInTheDocument();
    expect(h.selling).toHaveBeenCalledWith("p-1");
  });

  it("F1: an archived product shows nothing and reads nothing", async () => {
    h.product.mockResolvedValue({ ...onSale, archivedAt: new Date() });
    render(await AdminProductViewPage(params));
    expect(screen.queryByRole("region", { name: "Where it's selling" })).not.toBeInTheDocument();
    expect(h.selling).not.toHaveBeenCalled();
  });

  it("F1: a draft goes to the team's form, never to this block", async () => {
    h.product.mockResolvedValue({ ...onSale, isDraft: true });
    await expect(AdminProductViewPage(params)).rejects.toThrow("REDIRECT /admin/products/p-1/edit");
    expect(h.selling).not.toHaveBeenCalled();
  });

  it("F1: the shop's own block has no Why box", () => {
    render(<WhereSelling orgId="org-1" productId="p-1" productName="Abaya" places={places as never} refusals={{}} details={null} />);
    expect(screen.queryByLabelText(/Why \(the shop will read this\)/)).not.toBeInTheDocument();
  });
});

describe("a turned-down listing on the team's page (gap-fixes F1)", () => {
  const refused = { ...places, marketplaces: [{ ...places.marketplaces[0], status: { status: "attention", waiting: 0, issues: 1, at: null, nextCheckAt: null } }] };
  const refusals = { amazon: { label: "Amazon", issues: [{ message: "Missing brand", fact: null }] } };
  it("F1: it says why and links no shop-portal screen; the shop's own page does", () => {
    const { container, unmount } = render(<WhereSelling orgId="org-1" productId="p-1" productName="Abaya" places={refused as never} refusals={refusals as never} details={null} team />);
    expect(screen.getByText("Amazon says: Missing brand")).toBeInTheDocument();
    expect(container.querySelector('a[href^="/org/"]')).toBeNull();
    unmount();
    const shop = render(<WhereSelling orgId="org-1" productId="p-1" productName="Abaya" places={refused as never} refusals={refusals as never} details={null} />);
    expect(shop.container.querySelector('a[href^="/org/"]')).not.toBeNull();
  });
});

describe("who may reach it (gap-fixes F1)", () => {
  it("F1: the page sits under the admin layout, which sends a non-admin away before anything renders", async () => {
    vi.resetModules();
    vi.doMock("@/lib/admin-auth", () => ({ requirePlatformAdmin: () => Promise.reject(Object.assign(new Error("no"), { status: 403 })) }));
    vi.doMock("@server/shared/domain-error", async (o) => ({ ...(await o<object>()), isDomainError: () => true }));
    vi.doMock("@/components/layout/AdminSidebar", () => ({ AdminSidebar: () => null }));
    vi.doMock("@/components/layout/PortalHeader", () => ({ PortalHeader: () => null }));
    vi.doMock("@/data-access-layer/admin/refunds.dal", () => ({ refundsDAL: {} }));
    const { default: Layout } = await import("@/app/(admin)/admin/layout");
    await expect(Layout({ children: null })).rejects.toThrow("REDIRECT /");
  });
});
