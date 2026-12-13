/**
 * Instagram's fields travel with the draft (social-selling/instagram-publishing unit 3; D5, Q16): parsed by
 * the plug before they are stored, read back on the draft, and a story's collaborators refused at schedule.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DomainError } from "@server/shared/domain-error";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("instagram fields on a draft (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let postService: typeof import("@server/social/post.service").postService;
  let fx: Awaited<ReturnType<typeof ensureFixtures>>;
  const stamp = `igf-${Date.now().toString(36)}`;
  let assetId: string;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    await import("@server/channels/instagram-publish.service");
    ({ postService } = await import("@server/social/post.service"));
    fx = await ensureFixtures();
    ({ id: assetId } = await prisma.mediaAsset.create({
      data: { orgId: fx.orgId, kind: "IMAGE", ref: `https://media.test/${stamp}.webp`, source: "UPLOAD", state: "READY" },
      select: { id: true },
    }));
  });

  afterAll(async () => {
    if (!prisma) return;
    const ids = (await prisma.post.findMany({ where: { caption: { startsWith: stamp } }, select: { id: true } })).map((p) => p.id);
    await prisma.postDestination.deleteMany({ where: { postId: { in: ids } } });
    await prisma.post.deleteMany({ where: { id: { in: ids } } });
    await prisma.mediaAsset.deleteMany({ where: { id: assetId } });
  });

  const base = () => ({ caption: `${stamp} hello`, mediaIds: [assetId], productIds: [] as string[] });

  it("stores a feed's tags, collaborators and place as the plug parses them, and reads them back (R4)", async () => {
    const fields = { aspect: "PORTRAIT", userTags: [{ image: 0, handle: "@farida", x: 0.5, y: 0.4 }], collaborators: ["shop.two"], locationId: "123", locationName: "Mumbai" };
    const created = await postService.createDraft(fx.orgId, fx.userId, { ...base(), destinations: ["IG_FEED"], fields: { IG_FEED: fields } });
    expect(created.fields.IG_FEED).toEqual(fields);
    const saved = await postService.saveDraft(fx.orgId, created.id, { ...base(), destinations: ["IG_FEED"], version: created.version, fields: {} });
    expect(saved.fields.IG_FEED).toEqual(fields);
  });

  it("refuses a field the plug does not know, and a 4th collaborator, writing nothing", async () => {
    const created = await postService.createDraft(fx.orgId, fx.userId, { ...base(), destinations: ["IG_FEED"] });
    await expect(
      postService.saveDraft(fx.orgId, created.id, { ...base(), destinations: ["IG_FEED"], version: created.version, fields: { IG_FEED: { music: "x" } } }),
    ).rejects.toThrow(DomainError);
    await expect(
      postService.saveDraft(fx.orgId, created.id, { ...base(), destinations: ["IG_FEED"], version: created.version, fields: { IG_FEED: { collaborators: ["a", "b", "c", "d"] } } }),
    ).rejects.toThrow("Up to 3 collaborators.");
    expect((await postService.get(fx.orgId, created.id)).version).toBe(created.version);
  });

  it("refuses a story with collaborators before it is scheduled (Q16)", async () => {
    const created = await postService.createDraft(fx.orgId, fx.userId, { ...base(), destinations: ["IG_STORY"] });
    await expect(
      postService.schedule(fx.orgId, created.id, { ...base(), destinations: ["IG_STORY"], version: created.version, at: null, fields: { IG_STORY: { collaborators: ["a"] } } }),
    ).rejects.toThrow("A story can't have collaborators or a location.");
  });
});
