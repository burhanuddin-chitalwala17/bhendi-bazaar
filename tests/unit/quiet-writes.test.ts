/** The quiet draft scope's parse and refusal (listing-drafts D9), apart from the database. */
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { inQuietScope, quietWritesPlugin, refusedWrites, quietDraftWrites, QuietWriteRefused } from "@server/shared/quiet-writes";
import { noteStatement, onTableWrites, statementWrites } from "@server/shared/table-writes";

type PluginContext = Parameters<typeof quietWritesPlugin>[0];
const ctx = (sql: string | undefined): PluginContext => ({ sql, query: { type: "single", action: "executeRaw", query: null } });

describe("statementWrites (listing-drafts D9)", () => {
  it("names each write's verb and table, and a database function by name", () => {
    expect(statementWrites('INSERT INTO "public"."MediaAsset" ("id") VALUES ($1)')).toEqual([{ verb: "INSERT", table: "MediaAsset" }]);
    expect(statementWrites('UPDATE "public"."MediaAsset" SET "ref" = $1')).toEqual([{ verb: "UPDATE", table: "MediaAsset" }]);
    expect(statementWrites('DELETE FROM "ProductMedia" WHERE "productId" = $1')).toEqual([{ verb: "DELETE", table: "ProductMedia" }]);
    expect(statementWrites("SELECT bb_write_inherited(id) FROM unnest($1::text[]) AS id")).toEqual([{ verb: "bb_write_inherited", table: "ProductValue" }]);
  });
});

describe("refusedWrites (listing-drafts D9)", () => {
  it("lets a draft's own tables and the one-product answers writer through", () => {
    expect(refusedWrites('UPDATE "public"."Product" SET "name" = $1 WHERE "id" = $2 AND "putOnSaleAt" IS NULL')).toEqual([]);
    expect(refusedWrites('INSERT INTO "public"."ProductStock" ("id") VALUES ($1)')).toEqual([]);
    expect(refusedWrites('DELETE FROM "public"."ProductMedia" WHERE "productId" = $1')).toEqual([]);
    expect(refusedWrites("SELECT bb_write_answers($1, $2::jsonb, $3::jsonb, $4)")).toEqual([]);
    expect(refusedWrites('SELECT "id" FROM "Category" WHERE "id" = $1')).toEqual([]);
  });

  it("allows a new upload but no change to an existing asset", () => {
    expect(refusedWrites('INSERT INTO "public"."MediaAsset" ("id") VALUES ($1)')).toEqual([]);
    expect(refusedWrites('UPDATE "public"."MediaAsset" SET "ref" = $1 WHERE "id" = $2')).toEqual(['UPDATE "MediaAsset"']);
    expect(refusedWrites('DELETE FROM "public"."MediaAsset" WHERE "id" = $1')).toEqual(['DELETE "MediaAsset"']);
  });

  it("refuses another table and the fanned-out answers writers", () => {
    expect(refusedWrites('UPDATE "public"."ProductFamily" SET "name" = $1')).toEqual(['UPDATE "ProductFamily"']);
    expect(refusedWrites('INSERT INTO "public"."ProductPriceHistory" ("id") VALUES ($1)')).toEqual(['INSERT "ProductPriceHistory"']);
    expect(refusedWrites('SELECT bb_write_inherited(p."id") FROM "Product" p WHERE "orgId" = $1')).toEqual(['bb_write_inherited "ProductValue"']);
    expect(refusedWrites('SELECT bb_rederive_answers("id") FROM "Product" WHERE "productType" = $1')).toEqual(['bb_rederive_answers "ProductValue"']);
  });
  it("allows no upsert of an asset, which may update one on sale elsewhere", () => {
    expect(refusedWrites('INSERT INTO "public"."MediaAsset" ("id") VALUES ($1) ON CONFLICT ("id") DO UPDATE SET "ref" = $2')).toEqual(['INSERT "MediaAsset"']);
  });

  it("fails closed on a write the parse cannot name", () => {
    for (const sql of [
      'MERGE INTO "Org" o USING (VALUES ($1)) v ON true WHEN MATCHED THEN UPDATE SET "name" = $1',
      'TRUNCATE "Org"',
      'UPDATE ONLY "Org" SET "name" = $1',
      'DELETE FROM ONLY "Org"',
      'UPDATE /*x*/ "Org" SET "name" = $1',
      'COPY "Org" FROM STDIN',
    ]) expect(refusedWrites(sql), sql).toContain("unparsed write");
  });

  it("refuses any database function but the one-product answers writer, however it is quoted", () => {
    expect(refusedWrites('SELECT "bb_write_inherited"($1)')).toEqual(['bb_write_inherited "ProductValue"']);
    expect(refusedWrites("SELECT bb_sync_product_values($1)")).toEqual(["bb_sync_product_values()"]);
    expect(refusedWrites("SELECT bb_type_attributes_sync($1)")).toEqual(["bb_type_attributes_sync()"]);
  });

  it("a CTE write and lowercase SQL are read like any other", () => {
    expect(refusedWrites('WITH u AS (UPDATE "Org" SET "name" = $1 RETURNING 1) SELECT * FROM u')).toEqual(['UPDATE "Org"']);
    expect(refusedWrites('update "Org" set "name" = $1')).toEqual(['UPDATE "Org"']);
    expect(refusedWrites('SELECT "id" FROM "Product" WHERE "id" = $1 FOR NO KEY UPDATE')).toEqual([]);
  });
});

describe("the plugin (listing-drafts D9)", () => {
  it("tags nothing outside a scope, even a write it would refuse inside one", () => {
    expect(quietWritesPlugin(ctx('UPDATE "public"."Org" SET "name" = $1'))).toEqual({});
  });

  it("inside a scope, tags a quiet write and throws on any other before it runs", async () => {
    const run = inQuietScope("p1", async () => {
      expect(quietWritesPlugin(ctx('UPDATE "public"."Product" SET "name" = $1'))).toEqual({ quiet: "draft" });
      expect(() => quietWritesPlugin(ctx(undefined))).toThrow(QuietWriteRefused);
      expect(() => quietWritesPlugin(ctx('UPDATE "public"."Org" SET "name" = $1'))).toThrow(QuietWriteRefused);
    });
    await expect(run).rejects.toMatchObject({ writes: ["unrendered statement", 'UPDATE "Org"'] });
  });

  it("a refusal the save caught and committed past still rejects it, so it is retried loud", async () => {
    const refusal = inQuietScope("p1", async () => {
      await Promise.resolve(); // the refused statement comes after an earlier one has been awaited
      try {
        quietWritesPlugin(ctx('UPDATE "public"."Org" SET "name" = $1'));
      } catch {
        // a careless catch-all inside the save
      }
      return "committed";
    });
    await expect(refusal).rejects.toBeInstanceOf(QuietWriteRefused);
  });

  it("the loud retry leaves every scope, even one it was nested in", async () => {
    const tags: unknown[] = [];
    await inQuietScope("outer", async () => {
      let first = true;
      await quietDraftWrites("inner", async () => {
        if (first) {
          first = false;
          throw new QuietWriteRefused("inner", ["UPDATE \"Org\""]);
        }
        tags.push(quietWritesPlugin(ctx('UPDATE "public"."Org" SET "name" = $1')));
      });
    });
    expect(tags).toEqual([{}]);
  });

  it("a refused run is retried once outside the scope", async () => {
    const runs: boolean[] = [];
    const result = await quietDraftWrites("p1", async () => {
      let refused = false;
      try {
        quietWritesPlugin(ctx('UPDATE "public"."Org" SET "name" = $1'));
      } catch {
        refused = true;
      }
      runs.push(refused);
      if (refused) throw new QuietWriteRefused("p1", ["UPDATE \"Org\""]);
      return "done";
    });
    expect(result).toBe("done");
    expect(runs).toEqual([true, false]);
  });
});

describe("noteStatement (listing-drafts D9)", () => {
  it("the tag is spelled once, in table-writes.ts, so nothing else can forge it", () => {
    const files = execSync("git ls-files server src", { encoding: "utf8" }).split("\n").filter((f) => /\.tsx?$/.test(f));
    expect(files.filter((f) => readFileSync(f, "utf8").includes("quiet='draft'"))).toEqual([]);
  });


  it("a tagged statement clears nothing; the same statement untagged clears its table", () => {
    const heard: string[] = [];
    const stop = onTableWrites((tables) => heard.push(...tables));
    try {
      noteStatement(`UPDATE "public"."Product" SET "name" = $1 WHERE "id" = $2 /*quiet='draft'*/`);
      expect(heard).toEqual([]);
      noteStatement('UPDATE "public"."Product" SET "name" = $1 WHERE "id" = $2');
      expect(heard).toEqual(["Product"]);
      noteStatement(`UPDATE "public"."Product" SET "name" = $1 /*app='x',quiet='draft',route='y'*/`);
      expect(heard).toEqual(["Product"]);
    } finally {
      stop();
    }
  });
});
