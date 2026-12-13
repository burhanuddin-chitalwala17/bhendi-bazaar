/**
 * The WhatsApp card's catalogue line and details read as whatsapp-catalogue ux.md wrote them (D7, R9, R10).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

import { channelsApiClient } from "@/components/channel/channelsApiClient";
import { CATALOGUE } from "@/components/channel/channel-copy";
import { WhatsAppCatalogueLine } from "@/components/channel/whatsapp-catalogue-line";
import { CATALOGUE_LINE, type CatalogueDetailsDTO, type WhatsAppCatalogueDTO } from "@server/channels/whatsapp-catalogue/catalogue-view.types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));

const line = (over: Partial<WhatsAppCatalogueDTO> = {}): WhatsAppCatalogueDTO => ({
  line: CATALOGUE_LINE.SUCCESS, inCatalogue: 142, waiting: 0, total: 142, leftOut: 0, leftOutBy: {}, refused: 0,
  updatedAt: new Date(Date.now() - 3 * 60_000).toISOString(), ...over,
});

const DETAILS: CatalogueDetailsDTO = {
  inCatalogue: 142,
  leftOut: [{ reason: "ai_only", count: 2, products: [{ productId: "p1", name: "Abaya A", metaReason: null }, { productId: "p2", name: "Abaya B", metaReason: null }] }],
  refused: { count: 1, products: [{ productId: "p3", name: "Hijab C", metaReason: "The image is too small." }] },
};

afterEach(() => vi.restoreAllMocks());

describe("the WhatsApp catalogue line", () => {
  it("Success: the count and when it updated, with Sync now", () => {
    render(<WhatsAppCatalogueLine orgId="o1" catalogue={line()} />);
    expect(screen.getByText("142 products in your WhatsApp catalogue · updated 3 min ago")).toBeTruthy();
    expect(screen.getByRole("button", { name: CATALOGUE.syncNow })).toBeTruthy();
  });

  it("left out is counted with Fix to bulk-publish's WhatsApp screen (spec A5)", () => {
    render(<WhatsAppCatalogueLine orgId="o1" catalogue={line({ leftOut: 6, leftOutBy: { no_photo: 4, ai_only: 2 } })} />);
    expect(screen.getByText(/6 left out/)).toBeTruthy();
    expect(screen.getByRole("link", { name: CATALOGUE.fix }).getAttribute("href")).toBe("/org/o1/channels/whatsapp/publish");
  });

  it("refused opens the details: Meta's reason and Fix product, the left out grouped by why (spec A5, A6)", async () => {
    vi.spyOn(channelsApiClient, "whatsappCatalogue").mockResolvedValue({ line: null, details: DETAILS });
    render(<WhatsAppCatalogueLine orgId="o1" catalogue={line({ refused: 1, leftOut: 2, leftOutBy: { ai_only: 2 } })} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: CATALOGUE.refused(1) })));
    expect(await screen.findByText("The image is too small.")).toBeTruthy();
    expect(screen.getByRole("link", { name: CATALOGUE.fixProduct }).getAttribute("href")).toBe("/org/o1/products/p3/edit");
    expect(screen.getByRole("button", { name: "2 have only AI-made pictures" })).toBeTruthy();
    expect(screen.getByText("Abaya A")).toBeTruthy();
  });

  it("First use shows progress; Empty asks for a product; Stale is amber with changes waiting; Stopped says so", () => {
    const { rerender } = render(<WhatsAppCatalogueLine orgId="o1" catalogue={line({ line: CATALOGUE_LINE.FIRST_USE, inCatalogue: 40, total: 142, updatedAt: null })} />);
    expect(screen.getByText("Adding your products to WhatsApp · 40 of 142")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("40");
    rerender(<WhatsAppCatalogueLine orgId="o1" catalogue={line({ line: CATALOGUE_LINE.EMPTY, inCatalogue: 0 })} />);
    expect(screen.getByText(CATALOGUE.empty)).toBeTruthy();
    rerender(<WhatsAppCatalogueLine orgId="o1" catalogue={line({ line: CATALOGUE_LINE.STALE, waiting: 5, updatedAt: new Date(Date.now() - 2 * 3_600_000).toISOString() })} />);
    expect(screen.getByText(/updated 2 h ago · 5 changes waiting/).className).toContain("text-warning");
    rerender(<WhatsAppCatalogueLine orgId="o1" catalogue={line({ line: CATALOGUE_LINE.RETRYABLE })} />);
    expect(screen.getByText(CATALOGUE.retryable)).toBeTruthy();
    rerender(<WhatsAppCatalogueLine orgId="o1" catalogue={line({ line: CATALOGUE_LINE.STOPPED })} />);
    expect(screen.getByText(CATALOGUE.stopped)).toBeTruthy();
    expect(screen.queryByRole("button", { name: CATALOGUE.syncNow })).toBeNull();
  });

  it("Sync now: Syncing…, Still syncing… past 3 s, then Updated just now", async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(channelsApiClient, "whatsappCatalogueSync").mockResolvedValue({ result: "queued", queuedAt: new Date().toISOString() });
      const read = vi.spyOn(channelsApiClient, "whatsappCatalogueLine").mockResolvedValue({ line: line({ updatedAt: new Date(Date.now() + 1_000).toISOString() }) });
      render(<WhatsAppCatalogueLine orgId="o1" catalogue={line()} />);
      await act(async () => fireEvent.click(screen.getByRole("button", { name: CATALOGUE.syncNow })));
      expect(screen.getByText(CATALOGUE.syncing)).toBeTruthy();
      await act(async () => void (await vi.advanceTimersByTimeAsync(3_000)));
      expect(read).toHaveBeenCalled();
      expect(screen.getByText(CATALOGUE.synced)).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});
