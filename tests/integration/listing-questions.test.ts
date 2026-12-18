/**
 * The questions route against a real schema (ai-listing-assist U3, D14; R7, Q17). It reads the saved
 * answers and the shop's enabled marketplaces, calls no model, writes nothing, and reads only the
 * caller's own products.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { CHANNEL } from "@server/shared/channels";
import { FACT, MEASURE, ORIGIN, UNIT } from "@server/listing/listing-facts";
import { isDisposableDb, ensureFixtures, ensureOrgMember, setAnswers } from "../helpers/test-db";

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/admin-auth", () => ({
  requireSession: async () => ({ user: { id: session.userId } }),
}));

describe.skipIf(!isDisposableDb)("listing questions (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let GET: typeof import("@/app/api/org/[orgId]/products/[id]/questions/route").GET;
  const stamp = `lq-${Date.now().toString(36)}`;
  const typeKey = `${stamp}-kurta`;
  const theirNode = `${stamp}-KURTA`;
  let orgId: string;
  let otherOrgId: string;
  let categoryId: string;
  let untypedCategoryId: string;
  let productId: string;
  let untypedId: string;
  let otherShopsId: string;

  async function ask(id: string, asOrg = orgId) {
    const response = await GET(new NextRequest(`https://example.invalid/api/org/${asOrg}/products/${id}/questions`), {
      params: Promise.resolve({ orgId: asOrg, id }),
    });
    return { status: response.status, body: await response.json() };
  }

  const product = async (org: string, suffix: string, data: { categoryId: string; productType: string | null }) =>
    (
      await prisma.product.create({
        data: { name: `Kurta ${suffix}`, slug: `${stamp}-${suffix}`, description: "", price: 1000, thumbnail: "/brand/bhendi-bazaar.png", orgId: org, ...data },
        select: { id: true },
      })
    ).id;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ GET } = await import("@/app/api/org/[orgId]/products/[id]/questions/route"));
    let userId: string;
    ({ orgId, otherOrgId, userId } = await ensureFixtures());
    session.userId = userId;
    await ensureOrgMember(orgId, userId);
    await prisma.orgMember.deleteMany({ where: { orgId: otherOrgId, userId } });

    await prisma.productType.create({
      data: {
        key: typeKey,
        label: "Kurta (test)",
        facts: [FACT.COLOUR, FACT.MATERIAL],
        measures: [{ key: MEASURE.BUST, label: "Bust", unit: UNIT.INCH, required: true }],
        variantAxis: [],
        kinds: [],
        factLabels: { [FACT.MATERIAL]: "Fabric" },
        labelFrom: [],
      },
    });
    categoryId = (
      await prisma.category.create({
        data: { slug: `${stamp}-kurta`, name: `Kurta ${stamp}`, description: "", heroImage: "/brand/bhendi-bazaar.png", productType: typeKey },
        select: { id: true },
      })
    ).id;
    // A category no type is set on: the product's type is unknown, as a draft's is before its category.
    untypedCategoryId = (
      await prisma.category.create({
        data: { slug: `${stamp}-misc`, name: `Misc ${stamp}`, description: "", heroImage: "/brand/bhendi-bazaar.png" },
        select: { id: true },
      })
    ).id;
    await prisma.channelCategoryMap.create({
      data: { channel: CHANNEL.AMAZON, productType: typeKey, kind: null, theirCategory: theirNode, fit: "EXACT", checkedOn: new Date() },
    });
    await prisma.channelAttributeMap.create({
      data: { channel: CHANNEL.AMAZON, theirCategory: theirNode, fact: FACT.MATERIAL, theirAttribute: "material", required: true, freeText: true, checkedOn: new Date() },
    });
    await prisma.orgChannel.upsert({
      where: { orgId_channel: { orgId, channel: CHANNEL.AMAZON } },
      create: { orgId, channel: CHANNEL.AMAZON, enabled: true },
      update: { enabled: true },
    });
    productId = await product(orgId, "a", { categoryId, productType: typeKey });
    await setAnswers(productId, { facts: { [FACT.COLOUR]: { value: "black", origin: ORIGIN.PRODUCT } } });
    untypedId = await product(orgId, "b", { categoryId: untypedCategoryId, productType: null });
    otherShopsId = await product(otherOrgId, "c", { categoryId, productType: typeKey });
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.productValue.deleteMany({ where: { productId: { in: [productId, untypedId, otherShopsId].filter(Boolean) } } });
    await prisma.product.deleteMany({ where: { slug: { startsWith: stamp } } });
    await prisma.orgChannel.deleteMany({ where: { orgId } });
    await prisma.channelAttributeMap.deleteMany({ where: { theirCategory: theirNode } });
    await prisma.channelCategoryMap.deleteMany({ where: { productType: typeKey } });
    await prisma.category.deleteMany({ where: { id: { in: [categoryId, untypedCategoryId].filter(Boolean) } } });
    await prisma.productType.deleteMany({ where: { key: typeKey } });
  });

  it("asks the store's required measure, then what Amazon requires, and not what is answered (spec R7, D14)", async () => {
    const { status, body } = await ask(productId);
    expect(status).toBe(200);
    expect(body.noType).toBe(false);
    expect(body.questions.map((q: { key: string }) => q.key)).toEqual([MEASURE.BUST, FACT.MATERIAL]);
    expect(body.questions[1]).toMatchObject({ label: "Fabric", askedBy: [CHANNEL.AMAZON], step: "details" });
    expect(body.questions[0]).toMatchObject({ askedBy: [CHANNEL.STORE], unit: UNIT.INCH });
  });

  it("follows the saved answers at once, with no worker (hld.md D9)", async () => {
    await setAnswers(productId, {
      facts: { [FACT.COLOUR]: { value: "black", origin: ORIGIN.PRODUCT }, [FACT.MATERIAL]: { value: "cotton", origin: ORIGIN.PRODUCT } },
      measurements: { [MEASURE.BUST]: { value: 38, origin: ORIGIN.PRODUCT } },
    });
    try {
      const { body } = await ask(productId);
      expect(body.questions).toEqual([]);
    } finally {
      await setAnswers(productId, { facts: { [FACT.COLOUR]: { value: "black", origin: ORIGIN.PRODUCT } }, measurements: {} });
    }
  });

  it("a marketplace the shop does not sell on asks nothing", async () => {
    await prisma.orgChannel.update({ where: { orgId_channel: { orgId, channel: CHANNEL.AMAZON } }, data: { enabled: false } });
    try {
      const { body } = await ask(productId);
      expect(body.questions.map((q: { key: string }) => q.key)).toEqual([MEASURE.BUST]);
    } finally {
      await prisma.orgChannel.update({ where: { orgId_channel: { orgId, channel: CHANNEL.AMAZON } }, data: { enabled: true } });
    }
  });

  it("with no type says so and asks nothing yet (decisions Q40)", async () => {
    const { status, body } = await ask(untypedId);
    expect(status).toBe(200);
    expect(body).toEqual({ questions: [], noType: true });
  });

  it("another shop's product is not found, whatever its id", async () => {
    const { status } = await ask(otherShopsId);
    expect(status).toBe(404);
  });

  it("refuses a caller with no seat in that shop", async () => {
    const { status } = await ask(otherShopsId, otherOrgId);
    expect(status).toBe(403);
  });
});
