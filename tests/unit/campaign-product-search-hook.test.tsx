/** The campaign editor's product search hook (whatsapp-campaigns Q24). Requests are stubbed. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useCampaignProductSearch } from "@/components/campaigns/useCampaignProductSearch";

const client = vi.hoisted(() => ({ products: vi.fn() }));
vi.mock("@/components/campaigns/campaignsApiClient", () => ({ campaignsApiClient: client }));

const p = (id: string) => ({ id, name: id, onWhatsApp: true });

describe("useCampaignProductSearch", () => {
  beforeEach(() => {
    client.products.mockReset();
  });

  it("asks nothing for a blank box, and keeps results null until the first page lands", async () => {
    let answer!: (v: unknown) => void;
    client.products.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const { result } = renderHook(() => useCampaignProductSearch("org-1"));
    act(() => result.current.setTerm("   "));
    await new Promise((r) => setTimeout(r, 300));
    expect(client.products).not.toHaveBeenCalled();
    expect(result.current.results).toBeNull();

    act(() => result.current.setTerm(" kurta "));
    expect(result.current.searching).toBe(true);
    await waitFor(() => expect(client.products).toHaveBeenCalledWith("org-1", "kurta", 1, expect.anything()));
    expect(result.current.results).toBeNull();
    await act(async () => answer({ products: [p("a")], total: 31, nextPage: 2 }));
    expect(result.current.results?.map((r) => r.id)).toEqual(["a"]);
    expect(result.current.done).toBe(false);
  });

  it("appends the next page, and drops it once the term changes", async () => {
    client.products.mockImplementation(async (_org: string, q: string, page: number) =>
      q === "kurta" ? (page === 1 ? { products: [p("a")], total: 2, nextPage: 2 } : { products: [p("b")], total: 2, nextPage: null }) : { products: [p("z")], total: 1, nextPage: null },
    );
    const { result } = renderHook(() => useCampaignProductSearch("org-1"));
    act(() => result.current.setTerm("kurta"));
    await waitFor(() => expect(result.current.results?.map((r) => r.id)).toEqual(["a"]));
    await act(() => result.current.loadMore());
    expect(result.current.results?.map((r) => r.id)).toEqual(["a", "b"]);
    expect(result.current.done).toBe(true);

    act(() => result.current.setTerm("zari"));
    await waitFor(() => expect(result.current.results?.map((r) => r.id)).toEqual(["z"]));
  });
});
