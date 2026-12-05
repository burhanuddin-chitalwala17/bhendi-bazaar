/**
 * Disconnecting WhatsApp and Check now against a real database with Meta stubbed at the transport
 * (connect-whatsapp unit 3, D7, R12, Q13): our app is unsubscribed before the token goes, and no
 * credential remains (spec A7); the number is never deregistered.
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const RUN = Date.now();
const WABA = `31${RUN}`;
const PHONE = `41${RUN}`;
const TOKEN = "EAAGbusiness-token-disconnect";

type Answer = { status: number; body: unknown };
const OK: Answer = { status: 200, body: { success: true } };
const HEALTH = {
  [`/${PHONE}?`]: { status: 200, body: { display_phone_number: "+91 98765 43210", verified_name: "Niqab Boutique", quality_rating: "RED", messaging_limit_tier: "TIER_1K" } },
  [`/${WABA}?`]: { status: 200, body: {} },
};

function transport(answers: Record<string, Answer>) {
  const calls: Array<{ url: string; method: string; auth: string | null }> = [];
  const fn = async (url: string, init: RequestInit) => {
    calls.push({ url, method: String(init.method), auth: new Headers(init.headers).get("authorization") });
    const key = Object.keys(answers).find((k) => url.includes(k));
    if (!key) throw new Error(`unexpected call ${url}`);
    return new Response(JSON.stringify(answers[key].body), { status: answers[key].status, headers: { "content-type": "application/json" } });
  };
  return { fn, calls };
}

describe.skipIf(!isDisposableDb)("WhatsApp disconnect and Check now (local db)", () => {
  let orgId = "";
  let userId = "";

  beforeAll(async () => {
    ({ orgId, userId } = await ensureFixtures());
    vi.stubEnv("META_APP_ID", "1000000003");
    vi.stubEnv("META_APP_SECRET", "whatsapp-disconnect-secret-long");
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "whatsapp-disconnect-verify-token");
  });

  beforeEach(async () => {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.orgFeature.upsert({
      where: { orgId_feature: { orgId, feature: "social_selling" } },
      create: { orgId, feature: "social_selling", enabled: true },
      update: { enabled: true },
    });
  });

  afterEach(async () => {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelConnection.deleteMany({ where: { orgId, channel: "whatsapp" } });
  });

  afterAll(() => vi.unstubAllEnvs());

  async function service(t: ReturnType<typeof transport>) {
    const { whatsappConnectionService } = await import("@server/channels/whatsapp-connection.service");
    const { whatsappNumber } = await import("@server/channels/providers/meta/whatsapp-number");
    const { createGraphClient } = await import("@server/channels/providers/meta/graph-client");
    return whatsappConnectionService(whatsappNumber(createGraphClient({ transport: t.fn })));
  }

  async function connected(state = "CONNECTED", lastCheckedAt: Date | null = null) {
    const { prisma } = await import("@server/shared/prisma");
    const { encryptSecret } = await import("@server/shared/crypto");
    return (
      await prisma.channelConnection.create({
        data: {
          orgId, channel: "whatsapp", state, externalBusinessId: WABA, externalPhoneId: PHONE, externalAccountKind: "cloud",
          accessToken: encryptSecret(TOKEN), registeredPinSealed: encryptSecret("123456"), connectedById: userId,
          connectedAt: new Date(), lastCheckedAt,
        },
        select: { id: true },
      })
    ).id;
  }

  const row = async (id: string) => {
    const { prisma } = await import("@server/shared/prisma");
    return prisma.channelConnection.findUniqueOrThrow({ where: { id } });
  };

  it("unsubscribes with the token, then keeps no credential and never deregisters (spec A7)", async () => {
    const t = transport({ "/subscribed_apps": OK, ...HEALTH });
    const id = await connected();
    await (await service(t)).disconnect(orgId, userId);
    expect(t.calls.map((c) => `${c.method} ${new URL(c.url).pathname.split("/").pop()}`)).toEqual(["DELETE subscribed_apps"]);
    expect(t.calls.some((c) => c.url.includes("/deregister"))).toBe(false);
    const stored = await row(id);
    expect(stored).toMatchObject({ state: "DISCONNECTED", accessToken: null, registeredPinSealed: null, refreshToken: null, disconnectedById: userId });
  });

  it("still disconnects when Meta does not answer the unsubscribe", async () => {
    const t = transport({ "/subscribed_apps": { status: 500, body: { error: { code: 2 } } } });
    const id = await connected();
    await (await service(t)).disconnect(orgId, userId);
    expect(await row(id)).toMatchObject({ state: "DISCONNECTED", accessToken: null, registeredPinSealed: null });
  });

  it("a setup still running can be disconnected; a second disconnect finds nothing", async () => {
    const t = transport({ "/subscribed_apps": OK });
    const id = await connected("SETTING_UP");
    const wa = await service(t);
    await wa.disconnect(orgId, userId);
    expect((await row(id)).state).toBe("DISCONNECTED");
    const { NotFoundError } = await import("@server/shared/domain-error");
    await expect(wa.disconnect(orgId, userId)).rejects.toThrow(NotFoundError);
  });

  it("a sign-up that lands while Meta is asked to unsubscribe is not disconnected", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { encryptSecret } = await import("@server/shared/crypto");
    const { NotFoundError } = await import("@server/shared/domain-error");
    const id = await connected();
    const t = transport({ "/subscribed_apps": OK });
    const fn = t.fn;
    const racing = {
      fn: async (url: string, init: RequestInit) => {
        await prisma.channelConnection.update({ where: { id }, data: { state: "SETTING_UP", accessToken: encryptSecret("EAAGnew-token") } });
        return fn(url, init);
      },
      calls: t.calls,
    };
    await expect((await service(racing)).disconnect(orgId, userId)).rejects.toThrow(NotFoundError);
    expect((await row(id)).state).toBe("SETTING_UP");
  });

  it("Check now reads the health once, and answers from it within a minute", async () => {
    const t = transport(HEALTH);
    const id = await connected();
    const wa = await service(t);
    expect(await wa.check(orgId)).toBe("ok");
    expect((await row(id)).healthJson).toMatchObject({ quality: "RED", paymentSet: false });
    const calls = t.calls.length;
    expect(await wa.check(orgId)).toBe("ok");
    expect(t.calls.length).toBe(calls);
  });

  it("Check now is refused for a shop without Social selling", async () => {
    const { prisma } = await import("@server/shared/prisma");
    await connected();
    await prisma.orgFeature.update({ where: { orgId_feature: { orgId, feature: "social_selling" } }, data: { enabled: false } });
    const { FeatureLockedError } = await import("@server/shared/domain-error");
    await expect((await service(transport(HEALTH))).check(orgId)).rejects.toThrow(FeatureLockedError);
  });

  it("the card's poll says whether setup is still running", async () => {
    const wa = await service(transport({}));
    expect(await wa.settingUp(orgId)).toBe(false);
    await connected("SETTING_UP");
    expect(await wa.settingUp(orgId)).toBe(true);
  });
});
