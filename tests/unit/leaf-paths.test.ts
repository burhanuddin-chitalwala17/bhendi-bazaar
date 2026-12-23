/**
 * What a suggestion may choose a category from (ai-listing-assist D6, D7; spec A8): leaves only, each with its path from the root.
 */
import { describe, expect, it } from "vitest";
import { leafPaths } from "@server/catalog/category.tree";

const node = (id: string, name: string, parentId: string | null = null) => ({ id, name, parentId });

describe("the leaf categories a suggestion chooses from (spec A8)", () => {
  const tree = [node("women", "Women"), node("kurtas", "Kurtas", "women"), node("sarees", "Sarees", "women"), node("silk", "Silk", "sarees"), node("home", "Home")];

  it("lists only nodes with no children, with their path, in path order", () => {
    expect(leafPaths(tree)).toEqual([
      { id: "home", path: "Home" },
      { id: "kurtas", path: "Women > Kurtas" },
      { id: "silk", path: "Women > Sarees > Silk" },
    ]);
  });

  it("never offers a parent, so a suggested parent category is dropped by the parser", () => {
    expect(leafPaths(tree).map((leaf) => leaf.id)).not.toContain("women");
    expect(leafPaths(tree).map((leaf) => leaf.id)).not.toContain("sarees");
  });

  it("yields nothing for a cycle rather than hanging", () => {
    expect(leafPaths([node("a", "A", "b"), node("b", "B", "a"), node("c", "C", "b")])).toEqual([]);
  });
});
