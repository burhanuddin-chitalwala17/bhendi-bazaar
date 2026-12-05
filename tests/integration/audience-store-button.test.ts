/**
 * The Grow card's switch for the store page's "Get offers on WhatsApp" against a real schema (audience Q40): the
 * route saves it, audited, and the storefront's own profile read and the Grow card both carry it.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

/** The fixture user, set once fixtures exist: the audit log names a real user. */
const actor = vi.hoisted(() => ({ id: "" }));

// The route's own branch is under test, not the portal guard; a refusal answers through the real envelope.
vi.mock("@/lib/org-auth", async () => {
  const { toErrorResponse } = await import("@/lib/api-error-response");
  return {
    withOrg:
      (handler: (request: Request, scope: object, params: { orgId: string }) => Promise<Response>) =>
      async (request: Request, context: { params: Promise<{ orgId: string }> }) => {
        const params = await context.params;
        try {
          return await handler(request, { orgId: params.orgId, role: "MEMBER", userId: actor.id }, params);
        } catch (error) {
          return toErrorResponse(error);
        }
      },
  };
});

describe.skipIf(!isDisposableDb)("audience store button switch (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let orgId: string;
  let handle: string;

  const put = async (body: unknown) => {
    const { PUT } = await import("@/app/api/org/[orgId]/audience/store-button/route");
    return PUT(
      new Request(`http://localhost/api/org/${orgId}/audience/store-button`, { method: "PUT", body: JSON.stringify(body), headers: { "content-type": "application/json" } }) as never,
      { params: Promise.resolve({ orgId }) },
    );
  };
  const storedOn = async () => (await prisma.orgProfile.findUniqueOrThrow({ where: { orgId }, select: { offersButton: true } })).offersButton;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    let userId: string;
    ({ orgId, userId } = await ensureFixtures());
    actor.id = userId;
    handle = (await prisma.org.findUniqueOrThrow({ where: { id: orgId }, select: { handle: true } })).handle;
    await prisma.orgProfile.upsert({ where: { orgId }, create: { orgId }, update: {} });
  });

  afterAll(async () => {
    await prisma.orgProfile.update({ where: { orgId }, data: { offersButton: true } });
    await prisma.adminLog.deleteMany({ where: { action: "STORE_OFFERS_BUTTON_SET", resourceId: orgId } });
  });

  it("is on for a shop that never touched it, so shops that showed the button keep it", async () => {
    const fresh = await prisma.orgProfile.findUniqueOrThrow({ where: { orgId }, select: { offersButton: true } });
    expect(fresh.offersButton).toBe(true);
  });

  it("any member turns it off and on; the store page's read and the Grow card follow, each change audited", async () => {
    const { storefrontDAL } = await import("@/data-access-layer/storefront.dal");
    const { firstOfferService } = await import("@server/audience/first-offer.service");

    const versionBefore = (await prisma.orgProfile.findUniqueOrThrow({ where: { orgId }, select: { updatedAt: true } })).updatedAt;
    const off = await put({ on: false });
    expect(off.status).toBe(200);
    expect(await off.json()).toEqual({ on: false });
    expect(await storedOn()).toBe(false);
    // Shop details and the storefront editor compare on `updatedAt`: the switch must not make their open forms stale.
    expect((await prisma.orgProfile.findUniqueOrThrow({ where: { orgId }, select: { updatedAt: true } })).updatedAt).toEqual(versionBefore);
    expect((await storefrontDAL.getByHandle(handle))?.offersButton).toBe(false);
    expect((await firstOfferService.view(orgId)).storeButtonOn).toBe(false);

    const on = await put({ on: true });
    expect(await on.json()).toEqual({ on: true });
    expect(await storedOn()).toBe(true);

    const trail = await prisma.adminLog.findMany({ where: { adminId: actor.id, action: "STORE_OFFERS_BUTTON_SET", resourceId: orgId }, orderBy: { createdAt: "asc" } });
    expect(trail.map((row) => row.metadata)).toEqual([{ on: false }, { on: true }]);
  });

  it("refuses a body that is not exactly { on: boolean }, and changes nothing", async () => {
    for (const body of [{ on: "no" }, {}, { on: false, orgId: "other" }]) {
      expect((await put(body)).status).toBe(400);
    }
    expect(await storedOn()).toBe(true);
  });
});
