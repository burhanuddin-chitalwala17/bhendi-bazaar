/**
 * The WhatsApp Status handoff against a real schema (social-selling/whatsapp-status-kit unit 1; D1, D4; spec
 * R2, R5, R6, A1, A4): at the post's time the real plug turns the Status Ready and the shop is told once; the
 * shop's word then makes it Published or Skipped, only on its own Ready Status, and the bell lets it go.
 * Rendering is content's and tested in tests/unit/status-handoff-plug.test.ts; here it answers a URL.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ensureFixtures, ensureOrgMember, isDisposableDb } from "../helpers/test-db";

/** Runs while the picture is "rendering": lets a test play another run settling the destination meanwhile. */
const whileRendering: { run: (() => Promise<void>) | null } = { run: null };
vi.mock("@server/content/renditions.service", () => ({
  renditionUrl: vi.fn(async () => {
    await whileRendering.run?.();
    return "https://cdn.test/status.jpg";
  }),
}));

describe.skipIf(!isDisposableDb)("Status handoff (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let postService: typeof import("@server/social/post.service").postService;
  let postPublishService: typeof import("@server/social/post-publish.service").postPublishService;
  let statusHandoffService: typeof import("@server/social/status-handoff.service").statusHandoffService;
  let fx: Awaited<ReturnType<typeof ensureFixtures>>;
  const stamp = `status-${Date.now().toString(36)}`;
  const assets: string[] = [];
  const otherOrg = "another-shop";
  const otherOrgIds: string[] = [];

  const BEFORE_SIX = new Date("2026-11-28T10:00:00.000Z");
  const SIX_PM_UTC = new Date("2026-11-28T12:30:00.000Z");

  async function dueStatus(caption: string, at = "2026-11-28T18:00"): Promise<string> {
    const post = await postService.createDraft(fx.orgId, fx.userId, { caption: `${stamp} ${caption}`, mediaIds: [assets[0]], productIds: [], destinations: ["WA_STATUS"] });
    await postService.schedule(fx.orgId, post.id, { version: post.version, caption: post.caption, mediaIds: post.mediaIds, productIds: [], destinations: ["WA_STATUS"], at }, BEFORE_SIX);
    return post.id;
  }

  const status = async (postId: string) =>
    await prisma.postDestination.findFirstOrThrow({ where: { postId, kind: "WA_STATUS" }, select: { id: true, state: true, markedById: true, publishedAt: true } });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ postService } = await import("@server/social/post.service"));
    ({ postPublishService } = await import("@server/social/post-publish.service"));
    ({ statusHandoffService } = await import("@server/social/status-handoff.service"));
    const { resetDestinationPlugs } = await import("@server/social/destinations");
    resetDestinationPlugs();
    await import("@server/social/status-handoff.plug");
    fx = await ensureFixtures();
    await ensureOrgMember(fx.orgId, fx.userId);
    const row = await prisma.mediaAsset.create({
      data: { orgId: fx.orgId, kind: "IMAGE", ref: `https://media.test/${stamp}/0`, source: "UPLOAD", state: "READY" },
      select: { id: true },
    });
    assets.push(row.id);
  });

  afterAll(async () => {
    if (!prisma) return;
    const ids = (await prisma.post.findMany({ where: { caption: { startsWith: stamp } }, select: { id: true } })).map((p) => p.id);
    const destinationIds = (await prisma.postDestination.findMany({ where: { postId: { in: ids } }, select: { id: true } })).map((d) => d.id);
    const keys = destinationIds.map((id) => `post-due:${id}`);
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'notify.deliver' AND data->'payload'->>'deliveryId' IN (SELECT id FROM "Delivery" WHERE "eventKey" = ANY(${keys}))`;
    await prisma.delivery.deleteMany({ where: { eventKey: { in: keys } } });
    await prisma.notificationEvent.deleteMany({ where: { eventKey: { in: keys } } });
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'social.publish-due' AND data->'payload'->>'postId' = ANY(${ids})`;
    await prisma.postDestination.deleteMany({ where: { postId: { in: ids } } });
    await prisma.post.deleteMany({ where: { id: { in: ids } } });
    await prisma.org.deleteMany({ where: { id: { in: otherOrgIds } } });
    await prisma.mediaAsset.deleteMany({ where: { derivedFromId: { in: assets } } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assets } } });
  });

  it("at 6 pm the Status turns Ready for Status and the shop is told once, at once (spec A1, R2)", async () => {
    const postId = await dueStatus("six pm");
    expect(await postPublishService.publishDue(postId, 1, SIX_PM_UTC)).toEqual({ stale: false, settled: 1, held: 0 });
    const { id, state } = await status(postId);
    expect(state).toBe("READY");

    const events = await prisma.notificationEvent.findMany({ where: { eventKey: `post-due:${id}` }, select: { kind: true, orgId: true, facts: true } });
    expect(events).toEqual([{ kind: "post-due", orgId: fx.orgId, facts: { postId } }]);
    const deliveries = await prisma.delivery.findMany({ where: { eventKey: `post-due:${id}` }, select: { channel: true, timing: true } });
    expect(deliveries).toEqual(expect.arrayContaining([{ channel: "email", timing: "AT_ONCE" }, { channel: "badge", timing: "BADGE" }]));

    // The job again (a twin, or a retry) finds nothing to claim and tells nobody twice.
    await postPublishService.publishDue(postId, 1, SIX_PM_UTC);
    expect(await prisma.notificationEvent.count({ where: { eventKey: `post-due:${id}` } })).toBe(1);
    expect(await statusHandoffService.stillDue([{ postId }])).toEqual([true]);
  });

  it("\"I've posted it\" turns it Published, marked by the member; the bell lets it go (spec A4, R5)", async () => {
    const postId = await dueStatus("posted");
    await postPublishService.publishDue(postId, 1, SIX_PM_UTC);
    const answer = await statusHandoffService.markPosted(fx.orgId, fx.userId, postId, SIX_PM_UTC);
    expect(answer).toMatchObject({ postId, state: "PUBLISHED", missed: false });
    expect(await status(postId)).toMatchObject({ state: "PUBLISHED", markedById: fx.userId, publishedAt: SIX_PM_UTC });
    expect(await statusHandoffService.stillDue([{ postId }])).toEqual([false]);
    // A second tap answers the same; skipping a posted one is refused.
    expect(await statusHandoffService.markPosted(fx.orgId, fx.userId, postId)).toMatchObject({ state: "PUBLISHED" });
    await expect(statusHandoffService.markSkipped(fx.orgId, fx.userId, postId)).rejects.toThrow(/isn't waiting/);
  });

  it("after 24 hours an unposted one reads Not posted, still Ready, and can be skipped (spec A4, R6)", async () => {
    const postId = await dueStatus("missed");
    await postPublishService.publishDue(postId, 1, SIX_PM_UTC);
    const nextDay = new Date(SIX_PM_UTC.getTime() + 24 * 3_600_000);
    expect(await statusHandoffService.read(fx.orgId, postId, nextDay)).toEqual({ postId, state: "READY", missed: true, dueAt: SIX_PM_UTC.toISOString() });
    expect(await statusHandoffService.markSkipped(fx.orgId, fx.userId, postId, nextDay)).toMatchObject({ state: "SKIPPED", missed: false });
    expect(await status(postId)).toMatchObject({ state: "SKIPPED", markedById: fx.userId, publishedAt: null });
  });

  it("tells nobody when its claim was lost meanwhile: a later run settled it first (A-D8)", async () => {
    const postId = await dueStatus("lost claim");
    const { id } = await status(postId);
    // A run past its lease: another took the destination and failed it while this one was still rendering.
    whileRendering.run = async () => {
      await prisma.postDestination.update({ where: { id }, data: { state: "FAILED" } });
    };
    try {
      await postPublishService.publishDue(postId, 1, SIX_PM_UTC);
    } finally {
      whileRendering.run = null;
    }
    expect((await status(postId)).state).toBe("FAILED");
    expect(await prisma.notificationEvent.count({ where: { eventKey: `post-due:${id}` } })).toBe(0);
  });

  it("is refused before it is Ready, and is not found from another shop", async () => {
    const postId = await dueStatus("early");
    await expect(statusHandoffService.markPosted(fx.orgId, fx.userId, postId)).rejects.toThrow(/isn't waiting/);
    await postPublishService.publishDue(postId, 1, SIX_PM_UTC);
    await expect(statusHandoffService.markPosted(otherOrg, fx.userId, postId)).rejects.toThrow(/not found/i);
    expect((await status(postId)).state).toBe("READY");
  });

  it("the handoff page gets the caption, the 9:16 picture to share and every Status still Ready, earliest due first (unit 2, D3)", async () => {
    const later = await dueStatus("page later", "2026-11-28T18:00");
    const earlier = await dueStatus("page earlier", "2026-11-28T17:00");
    const rendition = await prisma.mediaAsset.create({
      data: {
        orgId: fx.orgId, kind: "IMAGE", ref: `https://media.test/${stamp}/status.jpg`, source: "UPLOAD", state: "READY",
        derivedFromId: assets[0], transform: { surface: "whatsappStatus" },
      },
      select: { id: true },
    });
    // Earlier first: the order the stepper walks, whichever page was opened.
    expect(await postPublishService.publishDue(later, 1, SIX_PM_UTC)).toMatchObject({ settled: 1 });
    expect(await postPublishService.publishDue(earlier, 1, SIX_PM_UTC)).toMatchObject({ settled: 1 });

    const page = await statusHandoffService.page(fx.orgId, later, SIX_PM_UTC);
    expect(page.status).toMatchObject({ postId: later, state: "READY", missed: false });
    expect(page.caption).toBe(`${stamp} page later`);
    expect(page.files).toEqual([{ assetId: rendition.id, kind: "picture", previewUrl: `https://media.test/${stamp}/status.jpg` }]);
    const ours = page.readyPostIds.filter((id) => id === later || id === earlier);
    expect(ours).toEqual([earlier, later]);
    // Another shop's Ready Status is never in this shop's stepper.
    const theirs = await prisma.org.create({
      data: { code: `ST-${stamp}`, handle: `st-${stamp}`, name: "Another shop", email: `st-${stamp}@example.invalid` },
      select: { id: true },
    });
    otherOrgIds.push(theirs.id);
    const foreign = await prisma.post.create({
      data: {
        orgId: theirs.id, createdById: fx.userId, caption: `${stamp} theirs`, state: "DONE", scheduledAt: SIX_PM_UTC,
        destinations: { create: { kind: "WA_STATUS", state: "READY" } },
      },
      select: { id: true },
    });
    expect((await statusHandoffService.page(fx.orgId, later, SIX_PM_UTC)).readyPostIds).not.toContain(foreign.id);

    // Posted: it leaves the stepper, and the page shows the result with nothing to share.
    await statusHandoffService.markPosted(fx.orgId, fx.userId, earlier, SIX_PM_UTC);
    const after = await statusHandoffService.page(fx.orgId, earlier, SIX_PM_UTC);
    expect(after.status.state).toBe("PUBLISHED");
    expect(after.files).toEqual([]);
    expect(after.readyPostIds).not.toContain(earlier);
    expect(after.readyPostIds).toContain(later);

    await expect(statusHandoffService.page(otherOrg, later)).rejects.toThrow(/not found/i);
  });
});
