/**
 * The store page's "Get offers on WhatsApp" (audience Q10, Q26, Q40): drawn only while the shop's WhatsApp is
 * connected and its Grow card switch is on, under the name on an unthemed page and in a themed page's footer.
 */
import { isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const dal = vi.hoisted(() => ({ getByHandle: vi.fn(), currentHandleFor: vi.fn(), categoriesFor: vi.fn(), promotionsFor: vi.fn() }));
const products = vi.hoisted(() => ({ getPage: vi.fn(), getProducts: vi.fn() }));
const storeButton = vi.hoisted(() => vi.fn());

vi.mock("@/data-access-layer/storefront.dal", () => ({ storefrontDAL: dal }));
vi.mock("@/data-access-layer/storefront-access.dal", () => ({
  STOREFRONT_ACCESS: { OPEN: "open", TEAM: "team", CLOSED: "closed" },
  storefrontClosedTo: async () => false,
  storefrontAccessDAL: { forViewer: async () => "open" },
}));
vi.mock("@/data-access-layer/products.dal", () => ({ productsDAL: products }));
vi.mock("next/font/google", () => {
  const face = () => ({ variable: "face", className: "face", style: {} });
  return { Space_Grotesk: face, Geist_Mono: face, Jost: face, Cormorant_Garamond: face, DM_Mono: face, DM_Sans: face, Mulish: face, Marcellus: face, Poppins: face };
});
vi.mock("@server/audience/audience.service", () => ({ audienceService: { storeButton } }));

import ShopLayout from "@/app/(store)/store/[handle]/layout";
import LandingPage from "@/app/(store)/store/[handle]/page";
import { waMeUrl } from "@/lib/wa-me";

const HREF = waMeUrl("919820012345", "YES ZAV1");

const shop = (themed: boolean, offersButton: boolean) => ({
  id: "org-zaveri",
  handle: "zaveri",
  name: "Zaveri & Sons",
  about: null,
  tagline: null,
  logoUrl: null,
  heroUrl: null,
  accent: null,
  themeKey: themed ? "darbar" : null,
  paletteKey: themed ? "emerald" : null,
  fontKey: null,
  offersButton,
});

/** Every `offersHref` handed to a component in the tree, directly or on its `shop`. */
function offersHrefs(node: ReactNode, found: unknown[] = []): unknown[] {
  if (Array.isArray(node)) node.forEach((child) => offersHrefs(child, found));
  if (!isValidElement(node)) return found;
  const props = node.props as { offersHref?: unknown; shop?: { offersHref?: unknown }; children?: ReactNode };
  if ("offersHref" in props) found.push(props.offersHref);
  if (props.shop && "offersHref" in props.shop) found.push(props.shop.offersHref);
  return offersHrefs(props.children, found);
}

const params = Promise.resolve({ handle: "zaveri" });
const unthemedPage = async () => LandingPage({ params, searchParams: Promise.resolve({}) });
const themedLayout = async () => ShopLayout({ children: null, params });

beforeEach(() => {
  vi.clearAllMocks();
  dal.currentHandleFor.mockResolvedValue(null);
  dal.categoriesFor.mockResolvedValue([]);
  dal.promotionsFor.mockResolvedValue([]);
  products.getPage.mockResolvedValue({ products: [], done: true });
  products.getProducts.mockResolvedValue([]);
  storeButton.mockResolvedValue({ digits: "919820012345", text: "YES ZAV1" });
});

describe("Get offers on WhatsApp on the store page (Q40)", () => {
  it("shows under the name on an unthemed page while connected and switched on", async () => {
    dal.getByHandle.mockResolvedValue(shop(false, true));
    expect(offersHrefs(await unthemedPage())).toEqual([HREF]);
  });

  it("hides on an unthemed page once switched off, without asking for the number", async () => {
    dal.getByHandle.mockResolvedValue(shop(false, false));
    expect(offersHrefs(await unthemedPage())).toEqual([null]);
    expect(storeButton).not.toHaveBeenCalled();
  });

  it("shows in a themed page's footer while connected and switched on", async () => {
    dal.getByHandle.mockResolvedValue(shop(true, true));
    expect(offersHrefs(await themedLayout())).toEqual([HREF]);
  });

  it("hides from a themed page's footer once switched off", async () => {
    dal.getByHandle.mockResolvedValue(shop(true, false));
    expect(offersHrefs(await themedLayout())).toEqual([null]);
    expect(storeButton).not.toHaveBeenCalled();
  });

  it("hides on both while WhatsApp is not connected, whatever the switch says", async () => {
    storeButton.mockResolvedValue(null);
    dal.getByHandle.mockResolvedValue(shop(false, true));
    expect(offersHrefs(await unthemedPage())).toEqual([null]);
    dal.getByHandle.mockResolvedValue(shop(true, true));
    expect(offersHrefs(await themedLayout())).toEqual([null]);
  });
});
