/**
 * Reading a WhatsApp number's existing catalogue as listings (whatsapp-catalogue-import D1), on
 * recorded pages of Meta's answers: the catalogue found, items paged by cursor, a grouped item, a price
 * typed as text never guessed, and Meta's failures in the words the listing read handles.
 */
import { describe, expect, it } from "vitest";
import { catalogueRead, listingOfItem, paiseFromCataloguePrice } from "@server/channels/providers/meta/catalogue-read";
import { createGraphClient } from "@server/channels/providers/meta/graph-client";
import { MarketplaceAuthError, MarketplaceRequestError, MarketplaceUnavailableError } from "@server/channels/providers/marketplace-provider";
import { copyablePhotos } from "@server/channels/listing-photos";
import type { ReadListing } from "@server/channels/channel-listing.repository";

type Answer = { status: number; body: unknown };

function recorded(answers: Array<[string, Answer]>) {
  const urls: string[] = [];
  const graph = createGraphClient({
    appSecret: () => "catalogue-read-secret",
    transport: async (url) => {
      urls.push(url);
      const hit = answers.find(([k]) => url.includes(k));
      if (!hit) throw new Error(`unexpected call ${url}`);
      return new Response(JSON.stringify(hit[1].body), { status: hit[1].status, headers: { "content-type": "application/json" } });
    },
  });
  return { reader: catalogueRead(graph), urls };
}

async function readAll(reader: ReturnType<typeof catalogueRead>) {
  const rows: ReadListing[] = [];
  const progress: Array<{ done: number; total: number | null }> = [];
  await reader.readListings(async () => "EAAG-token", "WABA-1", {
    alive: async () => {},
    account: async () => {},
    batch: async (batch, p) => {
      rows.push(...batch);
      progress.push(p);
    },
  });
  return { rows, progress };
}

const CATALOGS: [string, Answer] = ["/WABA-1/product_catalogs", { status: 200, body: { data: [{ id: "CAT-9" }] } }];

describe("WhatsApp catalogue reader (whatsapp-catalogue-import D1)", () => {
  it("follows Meta's cursor and keys each item on its retailer id (spec A1)", async () => {
    const page1 = Array.from({ length: 2 }, (_, i) => ({ id: `${100 + i}`, retailer_id: `SHAWL-${i}`, name: `Shawl ${i}`, price: "₹1,299.00" }));
    const { reader, urls } = recorded([
      CATALOGS,
      ["after=CURSOR-2", { status: 200, body: { data: [{ id: "200", retailer_id: "PINS-1", name: "Pins", price: "450.00 INR", retailer_product_group_id: "PINS" }] } }],
      ["/CAT-9/products", { status: 200, body: { data: page1, paging: { cursors: { after: "CURSOR-2" }, next: "https://graph.facebook.com/next" } } }],
    ]);
    const { rows, progress } = await readAll(reader);
    expect(rows.map((r) => r.sku)).toEqual(["SHAWL-0", "SHAWL-1", "PINS-1"]);
    expect(rows[0]).toMatchObject({ skuKey: "shawl-0", externalId: "100", title: "Shawl 0", pricePaise: 129_900, quantity: null });
    expect(rows[2]).toMatchObject({ pricePaise: 45_000, parentSku: "PINS" });
    expect(progress.map((p) => p.done)).toEqual([2, 3]);
    expect(urls.filter((u) => u.includes("/products"))).toHaveLength(2);
    expect(urls.every((u) => !u.includes("access_token"))).toBe(true);
  });

  it("reads no catalogue as none to settle", async () => {
    const { reader } = recorded([["/WABA-1/product_catalogs", { status: 200, body: { data: [] } }]]);
    const { rows, progress } = await readAll(reader);
    expect(rows).toEqual([]);
    expect(progress).toEqual([{ done: 0, total: 0 }]);
  });

  it("never guesses a price typed as text (spec hazard)", () => {
    expect(paiseFromCataloguePrice("Rs 1,299/-")).toBeNull();
    expect(paiseFromCataloguePrice("Rs. 1,299")).toBe(129_900);
    expect(paiseFromCataloguePrice("₹ 99.5")).toBe(9_950);
    expect(paiseFromCataloguePrice("$12.00")).toBeNull();
    expect(paiseFromCataloguePrice(undefined)).toBeNull();
  });

  it("keys an item without a retailer id on Meta's id, and a group of one is no group (Q3)", () => {
    expect(listingOfItem({ id: "77" })).toMatchObject({ sku: "77", skuKey: "77", parentSku: null });
    expect(listingOfItem({ id: "78", retailer_id: "A", retailer_product_group_id: "A" }).parentSku).toBeNull();
  });

  it("turns Meta's failures into the read's: 190 reconnect, a permission refusal stops, a 500 retries", async () => {
    const fail = (body: unknown, status: number) => recorded([["/WABA-1/product_catalogs", { status, body: { error: body } }]]).reader;
    await expect(readAll(fail({ code: 190 }, 400))).rejects.toBeInstanceOf(MarketplaceAuthError);
    await expect(readAll(fail({ code: 10 }, 403))).rejects.toBeInstanceOf(MarketplaceRequestError);
    await expect(readAll(fail({ code: 2 }, 500))).rejects.toBeInstanceOf(MarketplaceUnavailableError);
  });

  it("reads one item's photos for the Settle page", async () => {
    const { reader } = recorded([
      ["/555?", { status: 200, body: { id: "555", name: " Shawl ", description: "Warm", image_url: "https://cdn/a.jpg", additional_image_urls: ["https://cdn/b.jpg"] } }],
    ]);
    const detail = await reader.listingDetail(async () => "t", "WABA-1", { sku: "S", externalId: "555" });
    expect(detail).toEqual({ title: "Shawl", description: "Warm", photoUrls: ["https://cdn/a.jpg", "https://cdn/b.jpg"] });
  });

  it("lets Add as new copy an item's photos from Meta's hosts, and only there (spec A3)", () => {
    expect(
      copyablePhotos(["https://scontent.xx.fbcdn.net/v/a.jpg", "https://scontent-bom1-1.xx.fbcdn.net/b.jpg", "https://evil.example/fbcdn.net.jpg", "http://scontent.xx.fbcdn.net/c.jpg"]),
    ).toEqual(["https://scontent.xx.fbcdn.net/v/a.jpg", "https://scontent-bom1-1.xx.fbcdn.net/b.jpg"]);
  });
});
