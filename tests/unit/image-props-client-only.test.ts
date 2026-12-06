/**
 * `getImageProps` calls the custom image loader, which Next requires to be a client module; called
 * from a server component it throws and the whole page fails (a shop's framed hero photos took its
 * storefront down). Every caller is client code.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const ROOT = resolve(__dirname, "../..");

/** Reached only from client components, so it runs in the client graph without a directive of its own. */
const CLIENT_ONLY_HELPERS: Record<string, string> = {
  "src/components/shared/image-slot/measure.ts": "Imported only by the image-slot client components (checked below).",
};

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });

describe("getImageProps runs only in client code", () => {
  it("every file that calls it is a client module", () => {
    const offenders = files(join(ROOT, "src"))
      .filter((path) => /\bgetImageProps\b/.test(readFileSync(path, "utf8")))
      .map((path) => relative(ROOT, path))
      .filter((path) => !CLIENT_ONLY_HELPERS[path])
      .filter((path) => !/^\s*["']use client["']/.test(readFileSync(join(ROOT, path), "utf8")));
    expect(offenders).toEqual([]);
  });

  it("an exempt helper is imported only by client modules", () => {
    const isClient = (path: string) => /^\s*["']use client["']/.test(readFileSync(path, "utf8"));
    for (const helper of Object.keys(CLIENT_ONLY_HELPERS)) {
      const name = helper.split("/").pop()!.replace(/\.tsx?$/, "");
      const importers = files(join(ROOT, "src")).filter((path) =>
        new RegExp(`from ["'][^"']*/${name}["']`).test(readFileSync(path, "utf8")),
      );
      expect(importers.length, helper).toBeGreaterThan(0);
      expect(importers.filter((path) => !isClient(path)).map((path) => relative(ROOT, path)), helper).toEqual([]);
    }
  });
});
