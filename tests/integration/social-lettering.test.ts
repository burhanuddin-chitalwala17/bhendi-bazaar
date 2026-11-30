/**
 * Words on a post picture against a real schema (ai-images/social-posts unit 2; D2, Q55): Add words'
 * chips and the resolved words come from the shop's own live product and name, never another shop's;
 * a run records its words and hands them back on its DTO; the heading face is the shop's. Owns its fixtures.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("words on a post picture (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let letteringService: typeof import("@server/content/lettering.service").letteringService;
  let enhancementRepository: typeof import("@server/content/enhancement.repository").enhancementRepository;
  let toEnhancementDto: typeof import("@server/content/enhancement.types").toEnhancementDto;
  let fx: Awaited<ReturnType<typeof ensureFixtures>>;
  const stamp = `slt-${Date.now().toString(36)}`;
  const products: string[] = [];
  let assetId = "";

  async function aProduct(orgId: string, price: number) {
    const row = await prisma.product.create({
      data: {
        slug: `${stamp}-${products.length}`,
        name: `${stamp} piece ${products.length}`,
        description: "Created by tests/integration/social-lettering.test.ts",
        price,
        categoryId: fx.categoryId,
        orgId,
        thumbnail: "/brand/bhendi-bazaar.png",
      },
      select: { id: true },
    });
    products.push(row.id);
    return row.id;
  }

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ letteringService } = await import("@server/content/lettering.service"));
    ({ enhancementRepository } = await import("@server/content/enhancement.repository"));
    ({ toEnhancementDto } = await import("@server/content/enhancement.types"));
    fx = await ensureFixtures();
    const asset = await prisma.mediaAsset.create({
      data: { orgId: fx.orgId, kind: "IMAGE", ref: `https://media.test/${stamp}.webp`, objectKey: `media/${stamp}.webp`, source: "UPLOAD", state: "READY" },
      select: { id: true },
    });
    assetId = asset.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.enhancement.deleteMany({ where: { sourceAssetId: assetId } });
    await prisma.product.deleteMany({ where: { id: { in: products } } });
    await prisma.mediaAsset.deleteMany({ where: { id: assetId } });
  });

  it("builds the chips from the product's live price and the shop's name (ux journey 2)", async () => {
    const product = await aProduct(fx.orgId, 129_900);
    const org = await prisma.org.findUniqueOrThrow({ where: { id: fx.orgId }, select: { name: true } });
    const chips = await letteringService.chips(fx.orgId, product);
    expect(chips[0]).toEqual({ role: "price", productId: product, text: "₹1,299" });
    expect(chips.at(-1)).toEqual({ role: "shop", productId: null, text: org.name });
    await expect(letteringService.resolve(fx.orgId, [{ role: "price", productId: product }])).resolves.toEqual([{ role: "price", text: "₹1,299" }]);
  });

  it("never writes another shop's product onto a picture", async () => {
    const theirs = await aProduct(fx.otherOrgId, 50_000);
    await expect(letteringService.resolve(fx.orgId, [{ role: "price", productId: theirs }])).rejects.toMatchObject({ status: 404 });
    expect((await letteringService.chips(fx.orgId, theirs)).map((chip) => chip.role)).toEqual(["shop"]);
  });

  it("records a run's words and gives them back on its DTO; a run without words has none", async () => {
    const base = { orgId: fx.orgId, requesterId: null, sourceAssetId: assetId, tool: "STYLED" as const, preset: "no-face", provider: "generation", slot: null, purpose: "social" };
    const lettered = await enhancementRepository.create({ ...base, lettering: [{ role: "price", text: "₹999" }, { role: "own", text: "Eid" }] });
    const bare = await enhancementRepository.create(base);
    expect(toEnhancementDto(lettered, (key) => key).lettering).toEqual(["₹999", "Eid"]);
    expect(toEnhancementDto(bare, (key) => key).lettering).toEqual([]);
    expect((await enhancementRepository.findById(lettered.id))?.lettering).toEqual([{ role: "price", text: "₹999" }, { role: "own", text: "Eid" }]);
  });

  it("places words in the shop's heading face, its theme's own when it chose none", async () => {
    const { storefrontLookService } = await import("@server/catalog/storefront-look.service");
    const { FONTS } = await import("@server/catalog/storefront-themes");
    const family = await storefrontLookService.headingFamily(fx.orgId);
    expect(Object.values(FONTS).map((font) => font.family)).toContain(family);
  });
});
