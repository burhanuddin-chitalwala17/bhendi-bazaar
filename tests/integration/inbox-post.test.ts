/**
 * The post a comment thread opens with (inbox-core ux "Comment thread"; decisions Q29): the shop's own post found
 * by the platform's id through social, and nothing for a DM, an unknown post or another shop's.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("inbox thread post (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let inboxPost: typeof import("@server/inbox/inbox-post.service").inboxPost;
  let fx: Awaited<ReturnType<typeof ensureFixtures>>;
  const stamp = `ipost${Date.now().toString(36)}`;
  const assets: string[] = [];
  const posts: string[] = [];
  let otherOrg = "";

  async function post(orgId: string, caption: string, mediaIds: string[], platformId: string) {
    const { id } = await prisma.post.create({
      data: { orgId, caption, mediaIds, state: "DONE", createdById: fx.userId, destinations: { create: [{ kind: "IG_FEED", state: "PUBLISHED", platformId, permalink: `https://www.instagram.com/p/${platformId}/`, publishedAt: new Date("2026-11-22T06:30:00Z") }] } },
      select: { id: true },
    });
    posts.push(id);
    return id;
  }

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ inboxPost } = await import("@server/inbox/inbox-post.service"));
    fx = await ensureFixtures();
    for (const state of ["RETIRED", "READY"] as const) {
      const row = await prisma.mediaAsset.create({ data: { orgId: fx.orgId, kind: "IMAGE", ref: `https://media.test/${stamp}/${state}`, source: "UPLOAD", state }, select: { id: true } });
      assets.push(row.id);
    }
    otherOrg = (await prisma.org.create({ data: { code: stamp.toUpperCase(), handle: stamp, name: "Other shop", email: `${stamp}@example.invalid` }, select: { id: true } })).id;
  });

  afterAll(async () => {
    await prisma.postDestination.deleteMany({ where: { postId: { in: posts } } });
    await prisma.post.deleteMany({ where: { id: { in: posts } } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assets } } });
    await prisma.org.deleteMany({ where: { id: otherOrg } });
  });

  it("answers the shop's post: first picture still in the library, the caption's first line cut, when and where it went", async () => {
    const long = "Eid kurtas are here ".repeat(10).trim();
    const id = await post(fx.orgId, `${long}\n#eid #kurta`, assets, `${stamp}-ours`);
    const header = await inboxPost.of(fx.orgId, { kind: "COMMENT", postRef: `${stamp}-ours` });
    expect(header).toMatchObject({ postId: id, picture: `https://media.test/${stamp}/READY`, publishedAt: "2026-11-22T06:30:00.000Z", permalink: `https://www.instagram.com/p/${stamp}-ours/` });
    expect(header!.excerpt.length).toBe(120);
    expect(header!.excerpt.endsWith("…")).toBe(true);
    expect(long.startsWith(header!.excerpt.slice(0, -1))).toBe(true);
  });

  it("answers the first line with words in it whole, and no picture when none is left", async () => {
    await post(fx.orgId, "\n  New dupattas\nmore", [assets[0]], `${stamp}-bare`);
    expect(await inboxPost.of(fx.orgId, { kind: "COMMENT", postRef: `${stamp}-bare` })).toMatchObject({ excerpt: "New dupattas", picture: null });
  });

  it("cuts by character, so an emoji at the cut stays whole", async () => {
    await post(fx.orgId, `${"a".repeat(118)}😀😀😀`, [], `${stamp}-emoji`);
    const { excerpt } = (await inboxPost.of(fx.orgId, { kind: "COMMENT", postRef: `${stamp}-emoji` }))!;
    expect(excerpt).toBe(`${"a".repeat(118)}😀…`);
  });

  it("answers nothing for a DM, a comment with no post, a post made in the app, or another shop's post", async () => {
    await post(otherOrg, "Theirs", [], `${stamp}-theirs`);
    expect(await inboxPost.of(fx.orgId, { kind: "DM", postRef: `${stamp}-bare` })).toBeNull();
    expect(await inboxPost.of(fx.orgId, { kind: "COMMENT", postRef: null })).toBeNull();
    expect(await inboxPost.of(fx.orgId, { kind: "COMMENT", postRef: `${stamp}-in-the-app` })).toBeNull();
    expect(await inboxPost.of(fx.orgId, { kind: "COMMENT", postRef: `${stamp}-theirs` })).toBeNull();
  });
});
