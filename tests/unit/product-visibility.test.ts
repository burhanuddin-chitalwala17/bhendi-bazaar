/**
 * A product leaves sale by archiving (ADR-0029) and is not on sale until it is put on sale
 * (ADR-0088), and both rules have to hold at every place that reads a product.
 *
 * Some reads must exclude drafts and archived products, some keep archived ones but never a draft,
 * and some see drafts on purpose: the seller's own lists, SKU and slug uniqueness, org deletion's
 * count. A rule enforced by memory at that many call sites is missed at one, so this file pins the
 * census: every product read, relation read, raw SQL naming "Product" and literal `archivedAt` test outside
 * `product.visibility.ts` is counted by file and classed (listing-drafts D4).
 *
 * Same approach as `vocabulary.test.ts` and `design-tokens.test.ts`: read the source.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  ARCHIVED, DRAFTS, NOT_DRAFT, ON_SALE, PRODUCT_SHELVES, keepOnSale, onSaleSql, shelfFilter, shelfFromQuery,
} from "@server/catalog/product.visibility";
import { productListScopeSchema } from "@/lib/validation/schemas/product-list.schema";

const ROOTS = ["server", "src"];
const SKIP_DIRS = new Set(["node_modules", ".next", "migrations"]);
const VISIBILITY = "server/catalog/product.visibility.ts";
const READ_CALL = new RegExp(
  [
    String.raw`\b(?:prisma|tx|db)\.product\.(?:findMany|findFirst|findUnique|count|aggregate|groupBy)`,
    // a relation read from another model: a count, an include, a filter
    String.raw`\bproducts:\s*(?:true\b|\{\s*(?:where|some|every|none)\b)`,
    // raw SQL naming the table ($queryRaw, Prisma.sql)
    String.raw`\b(?:FROM|JOIN|UPDATE|INTO)\s+"Product"(?![A-Za-z])`,
    // a literal archive test, in a where, in SQL or in code
    String.raw`\barchivedAt\s*:\s*(?:null|\{\s*not:\s*null\s*\})`,
    String.raw`"archivedAt"\s+IS\s+(?:NOT\s+)?NULL`,
    String.raw`\barchivedAt\s*[!=]==?\s*null`,
    String.raw`!\s*[\w.?]*\barchivedAt\b`,
    String.raw`\barchivedAt\s*\?\s`,
  ].join("|"),
  "g",
);

/**
 * `on-sale only` — spreads ON_SALE (or `onSaleSql`): a buyer's, the platform's or a count's read.
 * `not a draft` — sees archived products on purpose but never a draft: by NOT_DRAFT, by narrowing
 *   (`toOnSale` and its kin), or because what it reads is only ever linked to a product on sale.
 * `sees drafts on purpose` — the seller's own lists and detail, uniqueness, the sheet's SKU pool,
 *   the draft's own writes, org deletion's count.
 */
const CLASSES = ["on-sale only", "not a draft", "sees drafts on purpose"] as const;
type ReadClass = (typeof CLASSES)[number];

const CENSUS: Record<string, { reads: Partial<Record<ReadClass, number>>; note: string }> = {
  "server/catalog/product.read.repository.ts": {
    reads: { "on-sale only": 19, "not a draft": 9, "sees drafts on purpose": 2 },
    note: "on-sale only — the storefront's own reads carry ON_SALE and FROM_ACTIVE_ORG together: listingFacts, categoryIdsForOrg, the picker's page and count, listSlugs (sitemap), listForChannelFeed (shopfront-feeds R4), getProducts and countProducts (one listingWhere), countOnSaleForOrg (a shop's Shop all {n}), isOnSale (which decides whether a product may be reviewed), getProductById, orgIdForSlug (storefront-themes D7), getProductBySlug, similar, hero, offer, search, and getFamilySiblings (a sibling's colour choices, R2); isAvailable (wishlist's save) spreads ON_SALE alone. not a draft — checkoutFacts, listForPricing, listForAllocation and listForStockCheck take NOT_DRAFT: they see archived rows so the gate names them (ADR-0029 D6), and a draft is missing to them, as a deleted product is (D5); lowestListPricesSince is raw SQL that tests putOnSaleAt itself; stockForPush (inventory-sync D3) reads only linked products, and a draft is never linked (D6); forListing (channel-listings D3) and listByIds (a promotion's chosen targets) take NOT_DRAFT, so a draft is never listed on a marketplace nor named an offer's target (D6, Q30); fromWithdrawnOrgAmong backs the org's sale gate and must see the archived rows it refuses. sees drafts on purpose — countOutsideOrg, the org-scoping guard, must see every row; notOnSaleAmong (NOT ON_SALE) backs the sale gate and cart's draftsAmong, so it must see the drafts and archived products it refuses (D5)",
  },
  "server/catalog/product-bulk.sql.ts": {
    reads: { "not a draft": 3, "sees drafts on purpose": 3 },
    note: "the two bulk statements moved out of product.repository.ts (its size pin, video-input U3). sees drafts on purpose — the price edit's lock, flag and update: a shop's bulk edit of its own products, a draft included. not a draft — the archive's lock, flag and update, which leave drafts out by their own putOnSaleAt test (listing-drafts D7)",
  },
  "server/catalog/product.repository.ts": {
    reads: { "not a draft": 10, "sees drafts on purpose": 7 },
    note: "every write to Product (the console's reads moved to product-lookup.repository.ts in listing-drafts U8, D1). not a draft — setArchived's audit action and stock push, and bulkArchiveIn's lock, flag and update (its putOnSaleAt test leaves a selection's drafts out and archives the rest, D7); and what a marketplace link reaches, which is never a draft (D6): setImages' ownership check, fillFromMarketplace (putOnSaleAt in its SQL, D2), setMarketplaceAnswer and clearFactIf under their locks, marketplaceFacts, familyMembers (family-merge). sees drafts on purpose — the draft commands (D11, D12): lockDraft and noDraft read a draft to refuse or word the refusal, putOnSaleOnce reads it under the lock against the minimum, and its slug check reads every slug, as createInTransaction's does (a slug is reserved by every row); skuConflictError names the holder of a SKU, draft or not; updateProduct's compare-and-set and replaceFacts' lock (dynamic-form Q16) serve the form's save; bulkSetPriceIn's lock, flag and update, a shop's bulk edit of its own products",
  },
  "server/catalog/product-draft-lookup.repository.ts": {
    reads: { "sees drafts on purpose": 1 },
    note: "byClientId finds the draft a device's own create id already made, so a retried create is answered by it and never makes a second (listing-drafts Q43); it is the shop's own product only, and refuses another shop's id without naming it",
  },
  "server/catalog/product-suggestion.sql.ts": {
    reads: { "sees drafts on purpose": 2 },
    note: "sees drafts on purpose — the statement that applies a suggestion (ai-listing-assist D15) reads and updates a draft only: its subquery and its update both name `putOnSaleAt IS NULL`, so a product on sale is never reached",
  },
  "server/catalog/product-lookup.repository.ts": {
    reads: { "on-sale only": 9, "not a draft": 4, "sees drafts on purpose": 24 },
    note: "the reads moved out of product.repository.ts (listing-drafts D1, U1 and U8). on-sale only — the categories-sold-by read (which keys the listing defaults: a shelf the org left stops asking for a tax code), mainProductTypeForOrg (a shop's claim list and suggested theme, storefront-themes Q44), and getStats' on-sale count, family count and stock read, and teamEditedSummary's count and first (Home's \"Our team changed\" counts what is on sale). not a draft — listWithSku, listForMatching, compareFacts and settleFacts (moved here in bulk-photo-drop U3, listing-drafts D1) serve channel-import and product-merge: they see archived products on purpose (channel-import Q4) and take NOT_DRAFT, since a draft is never linked (D6). on-sale only — priceRanges (bulk-photo-drop U4, D8): the on-sale price range of a category, which names ON_SALE's own two tests in its SQL (the table and the archive test). sees drafts on purpose — batchBasis (U4, D7, D8): the products a batch made, which are drafts the shop is answering for and the same shop's only. sees drafts on purpose — listSkusTaken, listSkuHolders (settle's and family's SKU clash, Q30) and listAllSlugs check every row, archived and drafts included, so a code is never reused; listLiveSkus (its read and its archivedAt test) is the sheet's SKU pool, which keeps drafts so a sheet row updates the draft rather than meeting the unique index (Q10); countWhere and listFactsWhere serve the fact correction, which reaches every product so none is put on sale with a corrected value missing (inherited-facts D5); ownersOf only maps a team's bulk selection to its shop; assistBasis reads a draft's or a product's own photographs for a suggestion, which changes nothing and reaches no buyer (ai-listing-assist D16); namesByIds only names a product in an issue's report; the console's getProducts (its four reads take the shop's shelf, drafts included, D4), getProductById (the shop's detail) and countDeleteBlockers; getStats' archived count (a draft is never archived, Product_draft_not_archived); listCopyOptions (narrowed after the read by onlyOnSale, D6). sale-preview U1: sellBasis (D1) reads a draft's or a product's own type, answers, description, photographs and stock, for the shop's own product only, to say where it would sell; it changes nothing and reaches no buyer. U11: shelfCounts (Home) counts on sale and drafts apart and names the draft touched last, and getStats' draft count, both the shop's own Drafts shelf (D16)",
  },
  "server/catalog/product-gallery.repository.ts": {
    reads: { "sees drafts on purpose": 1 },
    note: "sees drafts on purpose — galleryOf (video-input U5, D7) reads a draft's version and gallery in order, for the device to adopt what the job or a use appended; it names `putOnSaleAt: null`, so a product on sale is never reached, and it is the shop's own draft only",
  },
  "server/catalog/stock.repository.ts": {
    reads: { "sees drafts on purpose": 3 },
    note: "sees drafts on purpose — bulkSetCountedIn's join and its two archive tests: a seller may count stock on a draft before it goes on sale (A5), and an archived product is skipped only when the editor asked",
  },
  "server/catalog/product.service.ts": {
    reads: { "not a draft": 4, "sees drafts on purpose": 2 },
    note: "not a draft — four `archived` flags on rows already narrowed by toOnSale or onlyOnSale (channel-import's and product-merge's facts). sees drafts on purpose — skuHolders' `archived` flag, over every SKU holder, drafts included (Q30); sellBases' `archived` flag (sale-preview D1) over the shop's own product, which Where it will sell reads whether a draft or on sale",
  },
  "server/catalog/admin.product.service.ts": {
    reads: { "not a draft": 1 },
    note: "not a draft — restoreProduct returns a product that is not archived as it is; an archived product was on sale (D7)",
  },
  "server/catalog/bulk/bulk-product.service.ts": {
    reads: { "sees drafts on purpose": 1 },
    note: "sees drafts on purpose — the sheet's live SKU map over listSkusTaken: a draft's SKU names the draft a row updates (Q10)",
  },
  "server/catalog/org.repository.ts": {
    reads: { "not a draft": 6, "sees drafts on purpose": 1 },
    note: "not a draft — the platform's orgs table: three product counts and three stock sums take NOT_DRAFT, so a draft never swells a shop's figures (R8) while an archived product still counts as before. sees drafts on purpose — countProducts guards org deletion, and Product.orgId is Restrict, so a draft or an archived product blocks it exactly as an on-sale one does",
  },
  "server/catalog/category.repository.ts": {
    reads: { "sees drafts on purpose": 4 },
    note: "sees drafts on purpose — a category's product count is what refuses deleting it (admin.category.service), and Product.categoryId holds a draft's row as firmly as any",
  },
  "server/catalog/org-profile.repository.ts": {
    reads: { "on-sale only": 1 },
    note: "on-sale only — the public shops list: a shop whose only products are drafts is not listed",
  },
  "server/cart/cart.repository.ts": {
    reads: { "not a draft": 1 },
    note: "not a draft — drops lines whose product no longer exists; filtering here would delete a cart line for a withdrawn product, which a restore could not bring back. A draft's line is dropped by keepLinesOnSale on read (D5)",
  },
  "server/analytics/dashboard.repository.ts": {
    reads: { "on-sale only": 1 },
    note: "on-sale only — sellable inventory; the platform's counts never include a draft (R8)",
  },
  "server/analytics/widgets.repository.ts": {
    reads: { "on-sale only": 1 },
    note: "on-sale only — sellable inventory; the revenue and order reads beside it touch no product row",
  },
  "server/analytics/sales.repository.ts": {
    reads: { "on-sale only": 2 },
    note: "on-sale only — sellingLowStock's two joins: a shop's on-sale products selling low, by onSaleSql",
  },
  "server/listing/product-family.repository.ts": {
    reads: { "on-sale only": 1, "sees drafts on purpose": 1 },
    note: "on-sale only — the sellable count beside the family count (variants D6). sees drafts on purpose — memberCount counts every row that holds the family, a draft too",
  },
  "server/listing/product-readiness.repository.ts": {
    reads: { "on-sale only": 2, "not a draft": 1 },
    note: "on-sale only — readiness is computed for products on sale, and setup-requests' `typesInUse` likewise (a type sold only by drafts or archived products raises no request). not a draft — `byIds` sees archived products on purpose and returns `archivedAt`: a marketplace complaint about a product archived since raises nothing (setup-requests Q13); a complaint names only a linked product",
  },
  "server/listing/product-measure.repository.ts": {
    reads: { "sees drafts on purpose": 1 },
    note: "sees drafts on purpose — the measure row is made for a draft and asks whether it holds a name, price or the like to count as qualified (D14)",
  },
  "server/listing/product-type.repository.ts": {
    reads: { "sees drafts on purpose": 1 },
    note: "sees drafts on purpose — a type's usage count: a draft that answers to a type holds it as much as a product on sale",
  },
  "server/listing/product-value.repository.ts": {
    reads: { "sees drafts on purpose": 4 },
    note: "sees drafts on purpose — rederiving answers after a type, category or brand change runs over every product, so a draft is put on sale with today's answers",
  },
  "server/listing/channel-map.repository.ts": {
    reads: { "on-sale only": 3 },
    note: "on-sale only — valuesInUse, typesInUse and publishingTypesFor by onSaleSql: a word only a draft uses is not yet work, and nothing publishes a draft",
  },
  "server/listing/completeness.service.ts": {
    reads: { "on-sale only": 1 },
    note: "on-sale only — keeps the products not archived from forListing, which already dropped drafts",
  },
  "server/channels/channel-import.service.ts": {
    reads: { "not a draft": 1 },
    note: "not a draft — a linked product's archived flag; a draft is never linked (D6)",
  },
  "server/channels/channel-family.service.ts": {
    reads: { "not a draft": 1 },
    note: "not a draft — a family member's archived flag, on members already narrowed",
  },
  "server/channels/channel-stock.service.ts": {
    reads: { "not a draft": 1 },
    note: "not a draft — an archived linked product sends 0 (inventory-sync Q6); a draft is never linked",
  },
  "server/channels/listing-create.service.ts": {
    reads: { "not a draft": 1 },
    note: "not a draft — an archived product's new listing carries 0 stock; forListing narrowed drafts away",
  },
  "server/requests/marketplace/index.ts": {
    reads: { "not a draft": 1 },
    note: "not a draft — a complaint about a product archived since raises nothing (setup-requests Q13); a complaint names only a linked product",
  },
  "server/requests/ticket.repository.ts": {
    reads: { "on-sale only": 2 },
    note: "on-sale only — dropLeftSale's subquery drops needs whose product is no longer on sale; the engine imports no catalog code (setup-requests Q33), so the predicate is spelt out",
  },
  "src/components/product/console/productsList/components/ProductRowMenu.tsx": {
    reads: { "sees drafts on purpose": 3 },
    note: "sees drafts on purpose — the seller's own row menu offers Archive or Restore by its archived flag",
  },
  "src/app/(admin)/admin/products/[id]/page.tsx": {
    reads: { "sees drafts on purpose": 1 },
    note: "sees drafts on purpose — the team's page reads one product by id (a draft is sent to the form) and shows Where it's selling only when it is not archived",
  },
  "src/data-access-layer/admin/product-rows.ts": {
    reads: { "sees drafts on purpose": 1 },
    note: "sees drafts on purpose — a draft's row on the shop's Drafts shelf is built with archivedAt null, since a draft is never archived (D16)",
  },
  "src/components/product/console/productsList/components/ProductsTable.tsx": {
    reads: { "sees drafts on purpose": 2 },
    note: "sees drafts on purpose — the seller's own table dims an archived row",
  },
};

function sourceFiles(dir: string): string[] {
  let out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out = out.concat(sourceFiles(path));
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(path);
  }
  return out;
}

function readCensus(): Record<string, number> {
  const found: Record<string, number> = {};
  for (const root of ROOTS) {
    for (const file of sourceFiles(root)) {
      const path = file.split("\\").join("/");
      if (path === VISIBILITY) continue;
      const matches = readFileSync(file, "utf8").match(READ_CALL);
      if (matches) found[path] = matches.length;
    }
  }
  return found;
}

const total = (reads: Partial<Record<ReadClass, number>>) => Object.values(reads).reduce((n, c) => n + (c ?? 0), 0);

describe("every product read is classified (ADR-0029, listing-drafts D4)", () => {
  const found = readCensus();

  it("has no product read in a file this census does not know about (spec A2)", () => {
    const unknown = Object.keys(found).filter((file) => !(file in CENSUS));
    expect(
      unknown,
      "A new file reads products. Decide whether a buyer can reach it — if so spread ON_SALE " +
        "from server/catalog/product.visibility.ts — then add it to CENSUS with its class and reason."
    ).toEqual([]);
  });

  it("gives every read a class, and no other word (spec A2)", () => {
    const unclassed = Object.entries(CENSUS)
      .filter(([, { reads }]) => total(reads) === 0 || Object.keys(reads).some((key) => !CLASSES.includes(key as ReadClass)))
      .map(([file]) => file);
    expect(unclassed, `Every entry counts its reads under ${CLASSES.join(", ")}`).toEqual([]);
  });

  it("has not gained or lost a read in a file it does know about", () => {
    const drifted = Object.entries(CENSUS)
      .filter(([file, { reads }]) => (found[file] ?? 0) !== total(reads))
      .map(([file, { reads }]) => `${file}: expected ${total(reads)}, found ${found[file] ?? 0}`);
    expect(
      drifted,
      "A product read was added or removed. If added, decide whether it must exclude drafts " +
        "and archived products, then update its CENSUS class counts and note."
    ).toEqual([]);
  });

  it("states a reason for every file in the census", () => {
    for (const [file, { note }] of Object.entries(CENSUS)) {
      expect(note.length, `${file} needs a reason, not a placeholder`).toBeGreaterThan(20);
    }
  });
});

describe("the visibility fragments (listing-drafts D4)", () => {
  it("is on sale only when put on sale and not archived since", () => {
    expect(ON_SALE).toEqual({ putOnSaleAt: { not: null }, archivedAt: null });
  });

  it("keeps archived products but never a draft for reads of what a buyer could have seen", () => {
    expect(NOT_DRAFT).toEqual({ putOnSaleAt: { not: null } });
  });

  it("is a draft when never put on sale", () => {
    expect(DRAFTS).toEqual({ putOnSaleAt: null });
  });

  it("asks for a present timestamp when listing archived products", () => {
    expect(ARCHIVED).toEqual({ archivedAt: { not: null } });
  });

  it("writes the same predicate for raw SQL against the statement's alias", () => {
    expect(onSaleSql("p").sql).toBe('(p."putOnSaleAt" IS NOT NULL AND p."archivedAt" IS NULL)');
    expect(() => onSaleSql('p" OR 1=1 --')).toThrow(/Not a SQL alias/);
  });

  it("is a plain object, so spreading it cannot drop a caller's other conditions", () => {
    expect({ categoryId: "c1", ...ON_SALE }).toEqual({ categoryId: "c1", putOnSaleAt: { not: null }, archivedAt: null });
  });
});

describe("the narrowing behind the predicate (listing-drafts D3)", () => {
  it("drops a row the predicate missed and keeps the rest, so one draft is a missing line, not a 500", () => {
    const warn = console.warn;
    console.warn = () => {};
    try {
      const rows = [{ id: "on", name: "Kurta", price: 100 }, { id: "draft", name: null, price: null }];
      expect(keepOnSale(rows, "test").map((row) => row.id)).toEqual(["on"]);
    } finally {
      console.warn = warn;
    }
  });
});

describe("the shelves (listing-drafts D4)", () => {
  it("are on sale, drafts, archived and all", () => {
    expect([...PRODUCT_SHELVES]).toEqual(["on_sale", "drafts", "archived", "all"]);
  });

  it("defaults to on sale, so drafts and archived products are asked for", () => {
    expect(shelfFilter()).toEqual(ON_SALE);
    expect(shelfFilter("on_sale")).toEqual(ON_SALE);
    expect(shelfFilter("drafts")).toEqual(DRAFTS);
    expect(shelfFilter("archived")).toEqual(ARCHIVED);
  });

  it("means by `all` everything a buyer ever could have seen, never a draft", () => {
    expect(shelfFilter("all")).toEqual(NOT_DRAFT);
  });

  it("no longer reads N−1's `available`: the alias was release N's only (D4, H7)", () => {
    expect(productListScopeSchema.safeParse({ shelf: "available" }).success).toBe(false);
    expect(productListScopeSchema.parse({ shelf: "drafts" })).toEqual({ shelf: "drafts" });
    expect(productListScopeSchema.parse({ shelf: "on_sale" })).toEqual({ shelf: "on_sale" });
  });

  it("matches a typed shelf against the closed set, never casting it (Invariant 4)", () => {
    expect(shelfFromQuery(undefined)).toBe("on_sale");
    expect(shelfFromQuery("everything")).toBe("on_sale");
    expect(shelfFromQuery("archived")).toBe("archived");
    expect(productListScopeSchema.safeParse({ shelf: "everything" }).success).toBe(false);
  });
});
