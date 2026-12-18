/**
 * A draft's price, name, slug and photo are null (ADR-0088). `?? 0` on a price or `?? ""` on a name
 * turns that null into a zero-rupee or nameless product a buyer could see; the narrowing in
 * `product.visibility.ts` is the answer instead (listing-drafts D3).
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOTS = ["server", "src"];
const SKIP_DIRS = new Set(["node_modules", ".next"]);
// A bare `.price`/`.slug`/`.thumbnail`, or a product's `.name`: other prices (`amountOffPaise`) and names are not a draft's.
const FALLBACK = /\.(?:price|slug|thumbnail)\s*(?:\?\?|\|\|)\s*(?:0\b|""|''|``)|[pP]roduct\??\.name\s*(?:\?\?|\|\|)\s*(?:""|''|``)/;
/** Files that may, with why. */
const EXEMPT: Record<string, string> = {
  "src/data-access-layer/admin/product-details.ts": "the form's opening values for a draft: an unentered name or price is an empty box to fill, and the buyer's reads go through the narrowed type",
  "src/components/shared/forms/product/product-defaults.ts": "the form's starting values: a blank name is an empty field to type into, never shown to a buyer",
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return SKIP_DIRS.has(entry) ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry) ? [path] : [];
  });
}

describe("no fallback on a product's money or name (listing-drafts D3)", () => {
  it("finds no `?? 0` on a price or `?? \"\"` on a product's name, slug or photo", () => {
    const hits = ROOTS.flatMap(sourceFiles).filter((file) => !(file in EXEMPT)).flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, i) => (FALLBACK.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : [])),
    );
    expect(hits).toEqual([]);
  });

  it("the pattern catches the shapes it is for", () => {
    for (const bad of ["p.price ?? 0", "row.slug ?? \"\"", "product?.name ?? ''", "line.product.thumbnail ?? ``", "p.price || 0"]) {
      expect(FALLBACK.test(bad), bad).toBe(true);
    }
    for (const fine of ["promotion.amountOffPaise ?? 0", "org?.name ?? \"\"", "p.price === null ? sum : sum + p.price"]) {
      expect(FALLBACK.test(fine), fine).toBe(false);
    }
  });
});
