/**
 * A product's answers live in the value rows since the switch (listing-model/dynamic-form Q16); the old
 * columns were archived and dropped (retire-old-paths R3, R4). Nothing may name them again, nor the archive,
 * which is a record and not a second place for an answer to live.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOTS = ["server", "src", "worker"];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : files(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("answers live in the value rows", () => {
  it("nothing names the dropped columns or reads the archive", () => {
    const all = [...ROOTS, "scripts"].flatMap(files);
    expect(all.length).toBeGreaterThan(500);
    const offenders = all.filter((f) => /\b(factsFrozen|measurementsFrozen|productAnswersArchive|ProductAnswersArchive)\b/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("no raw query or JSON-path filter reads the frozen columns, which the type checker cannot see", () => {
    const raw = /jsonb_each\(\w*\.?"?(facts|measurements)"?\)|\w\."?(facts|measurements)"?\s*(IS |->>?|<>)|"(facts|measurements)"\s*(->>?|\?(?!\?)| IS )|SELECT "?(facts|measurements)\b|\b(facts|measurements): \{\s*(path|equals|not):/;
    expect(ROOTS.flatMap(files).filter((f) => raw.test(readFileSync(f, "utf8")))).toEqual([]);
  });

  it("only listing's value repository writes ProductValue", () => {
    const writers = ROOTS.flatMap(files).filter((f) => /\.productValue\.(create|update|upsert|delete)|(INSERT INTO|UPDATE|DELETE FROM) "ProductValue"|\b(bb_write_answers|bb_write_inherited|bb_rederive_answers)\s*\(/.test(readFileSync(f, "utf8")));
    expect(writers).toEqual(["server/listing/product-value.repository.ts"]);
  });
});
