/**
 * The Home card's posts figure against a real schema (social-home D1, spec A1): posts out in the last seven
 * days count once however many places they reached, and the next due is the earliest scheduled post.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const RUN = Date.now();
const NOW = new Date("2026-12-04T06:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!isDisposableDb)("social home figures (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let postsRead: typeof import("@server/social/posts.read").postsRead;
  let orgId: string;
  let userId: string;

  async function post(state: string, scheduledAt: Date | null, published: Array<Date | null> = []) {
    return await prisma.post.create({
      data: {
        orgId,
        createdById: userId,
        state,
        scheduledAt,
        destinations: { create: published.map((at, i) => ({ kind: ["IG_FEED", "IG_STORY", "WA_STATUS"][i], state: at ? "PUBLISHED" : "QUEUED", publishedAt: at })) },
      },
      select: { id: true },
    });
  }

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ postsRead } = await import("@server/social/posts.read"));
    userId = (await ensureFixtures()).userId;
    orgId = (
      await prisma.org.create({
        data: { code: `SH${RUN}`, handle: `social-home-${RUN}`, name: "Social Home Shop", email: `sh${RUN}@example.invalid`, profile: { create: {} }, listingDefaults: { create: {} } },
        select: { id: true },
      })
    ).id;
  });

  afterAll(async () => {
    const posts = await prisma.post.findMany({ where: { orgId }, select: { id: true } });
    await prisma.postDestination.deleteMany({ where: { postId: { in: posts.map((p) => p.id) } } });
    await prisma.post.deleteMany({ where: { orgId } });
    await prisma.orgListingDefaults.deleteMany({ where: { orgId } }).catch(() => undefined);
    await prisma.orgProfile.deleteMany({ where: { orgId } }).catch(() => undefined);
    await prisma.org.delete({ where: { id: orgId } }).catch(() => undefined);
  });

  it("answers nothing for a shop that has never posted", async () => {
    await expect(postsRead.week(orgId, NOW)).resolves.toEqual({ published: 0, nextDueAt: null });
  });

  it("counts posts out this week once each, and names the next one due (spec A1)", async () => {
    await post("DONE", new Date(NOW.getTime() - DAY), [new Date(NOW.getTime() - DAY), new Date(NOW.getTime() - DAY)]);
    await post("DONE", new Date(NOW.getTime() - 2 * DAY), [new Date(NOW.getTime() - 2 * DAY)]);
    await post("DONE", new Date(NOW.getTime() - 9 * DAY), [new Date(NOW.getTime() - 9 * DAY)]);
    const sixPm = new Date("2026-12-04T12:30:00.000Z");
    await post("SCHEDULED", new Date("2026-12-05T12:30:00.000Z"), [null]);
    await post("SCHEDULED", sixPm, [null]);
    await post("DRAFT", null);

    await expect(postsRead.week(orgId, NOW)).resolves.toEqual({ published: 2, nextDueAt: sixPm.toISOString() });
  });
});
