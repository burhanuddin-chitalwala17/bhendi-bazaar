/**
 * Connecting Instagram on Unified login against a real database, with Meta's answers stubbed at the
 * transport (connect-instagram D6): a professional account connects with its token sealed and webhooks
 * asked for (A1); no shared account stores nothing (A3); another shop's account and a different
 * account on reconnect are refused (A4); a state for another channel or a refused sign-in connects nothing.
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const RUN = Date.now();
const IG_ID = `1784${RUN}`;

type Answer = { status: number; body: unknown };
function transport(answers: Record<string, Answer | (() => Answer)>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fn = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const key = Object.keys(answers).find((k) => url.includes(k));
    if (!key) throw new Error(`unexpected call ${url}`);
    const answer = typeof answers[key] === "function" ? (answers[key] as () => Answer)() : (answers[key] as Answer);
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": "application/json" } });
  };
  return { fn, calls };
}

const happy = (overrides: Record<string, Answer> = {}) =>
  transport({
    "/oauth/access_token": { status: 200, body: { access_token: "EAAbusiness-token-value", token_type: "bearer" } },
    "/me/assigned_instagram_accounts": { status: 200, body: { data: [{ id: IG_ID, username: "zarahijab" }] } },
    "/subscribed_apps": { status: 200, body: { success: true } },
    ...overrides,
  });

describe.skipIf(!isDisposableDb)("Instagram connect (local db)", () => {
  let orgId = "";
  let otherOrgId = "";
  let userId = "";

  beforeAll(async () => {
    ({ orgId, otherOrgId, userId } = await ensureFixtures());
    vi.stubEnv("SOCIAL_CONNECT", "instagram");
    vi.stubEnv("META_APP_ID", "1000000001");
    vi.stubEnv("META_APP_SECRET", "instagram-connect-secret-long");
    vi.stubEnv("META_INSTAGRAM_CONFIG_ID", "2000000002");
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "instagram-connect-verify-token");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
    vi.stubEnv("HOME_BRAND_ORG_ID", orgId);
  });

  afterEach(async () => {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: [orgId, otherOrgId] }, channel: "instagram" } });
  });

  afterAll(() => vi.unstubAllEnvs());

  async function service(t: ReturnType<typeof transport>) {
    const { instagramConnectService } = await import("@server/channels/instagram-connect.service");
    const { instagramLogin } = await import("@server/channels/providers/meta/instagram-login");
    const { createGraphClient } = await import("@server/channels/providers/meta/graph-client");
    const { metaAppSecret } = await import("@server/channels/providers/meta/settings");
    return instagramConnectService(instagramLogin(createGraphClient({ transport: t.fn, appSecret: metaAppSecret })));
  }

  async function stateFor(org: string, purpose: "connect" | "reconnect" = "connect", channel = "instagram") {
    const { signConnectState, verifyConnectState } = await import("@server/channels/connect-state");
    const check = verifyConnectState(signConnectState({ orgId: org, userId, channel: channel as "instagram", purpose }));
    if (!check.ok) throw new Error("state did not verify");
    return check.state;
  }

  const row = async (org: string) => {
    const { prisma } = await import("@server/shared/prisma");
    return prisma.channelConnection.findUnique({ where: { orgId_channel: { orgId: org, channel: "instagram" } } });
  };

  it("A1: the link opens Facebook Login for Business under Instagram's configuration, signed state attached", async () => {
    const ig = await service(happy());
    const start = await ig.start(orgId, userId);
    expect("redirectTo" in start).toBe(true);
    const url = new URL((start as { redirectTo: string }).redirectTo);
    expect(url.origin + url.pathname).toBe("https://www.facebook.com/dialog/oauth");
    expect(url.searchParams.get("config_id")).toBe("2000000002");
    expect(url.searchParams.get("prompt")).toBe("login");
    expect(url.searchParams.has("scope")).toBe(false);
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/channels/instagram/callback");
    expect(ig.readReturn(new URLSearchParams({ state: url.searchParams.get("state")!, code: "c" })).check.ok).toBe(true);
  });

  it("A1: a shared professional account connects; the token is stored sealed, never plain, and webhooks are asked for", async () => {
    const t = happy();
    const ig = await service(t);
    expect(await ig.complete(await stateFor(orgId), { code: "CODE", declined: false })).toBe("connected");
    const stored = await row(orgId);
    expect(stored).toMatchObject({ state: "CONNECTED", externalAccountId: IG_ID, refreshToken: null, connectedById: userId });
    expect(stored?.accessToken).toMatch(/^v\d+:/);
    expect(JSON.stringify(stored)).not.toContain("EAAbusiness");
    // The business token never expires (D6): nothing to renew.
    expect(stored?.accessTokenExpiresAt).toBeNull();
    expect(stored?.externalAccountKind).toBeNull();
    expect(t.calls.some((c) => c.url.includes(`/${IG_ID}/subscribed_apps`) && c.init.method === "POST")).toBe(true);
    // The token travels in the header, never in a query string a log could keep.
    for (const c of t.calls) expect(c.url).not.toContain("EAAbusiness");
  });

  it("a connect queues `connection ready` for the shop in its transaction; a refused one queues none (post-composer Q14)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const ready = async (org: string) =>
      Number((await prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT count(*)::bigint AS n FROM pgboss.job WHERE data->>'type' = 'social.connection-ready'
        AND data->'payload'->>'orgId' = ${org} AND data->'payload'->>'platform' = 'instagram'`)[0].n);
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'social.connection-ready' AND data->'payload'->>'orgId' = ${orgId}`;
    const ig = await service(happy());
    await prisma.channelConnection.deleteMany({ where: { orgId, channel: "instagram" } });
    expect(await ig.complete(await stateFor(orgId), { code: "CODE", declined: false })).toBe("connected");
    expect(await ready(orgId)).toBe(1);
    expect(await ig.complete(await stateFor(orgId), { code: null, declined: true })).not.toBe("connected");
    expect(await ready(orgId)).toBe(1);
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'social.connection-ready' AND data->'payload'->>'orgId' = ${orgId}`;
  });

  it("A3: no professional account shared (a personal one never is) stores nothing and asks for no webhooks", async () => {
    const t = happy({ "/me/assigned_instagram_accounts": { status: 200, body: { data: [] } } });
    const ig = await service(t);
    expect(await ig.complete(await stateFor(orgId), { code: "CODE", declined: false })).toBe("personal");
    expect(await row(orgId)).toBeNull();
    expect(t.calls.some((c) => c.url.includes("subscribed_apps"))).toBe(false);
  });

  it("A4: an account another shop holds is refused, and nothing is stored for this shop", async () => {
    const ig = await service(happy());
    expect(await ig.complete(await stateFor(otherOrgId), { code: "CODE", declined: false })).toBe("connected");
    expect(await ig.complete(await stateFor(orgId), { code: "CODE", declined: false })).toBe("other_shop");
    expect(await row(orgId)).toBeNull();
  });

  it("A4: a reconnect that signs in with a different account is refused; the connected one stays", async () => {
    const ig = await service(happy());
    expect(await ig.complete(await stateFor(orgId), { code: "CODE", declined: false })).toBe("connected");
    const other = await service(happy({ "/me/assigned_instagram_accounts": { status: 200, body: { data: [{ id: `${IG_ID}9`, username: "another" }] } } }));
    expect(await other.complete(await stateFor(orgId, "reconnect"), { code: "CODE", declined: false })).toBe("different_account");
    expect((await row(orgId))?.externalAccountId).toBe(IG_ID);
  });

  it("a refused sign-in, an expired code and a silent Instagram each connect nothing, with their own outcome", async () => {
    const ig = await service(happy());
    expect(await ig.complete(await stateFor(orgId), { code: null, declined: true })).toBe("cancelled");
    const expired = await service(happy({ "/oauth/access_token": { status: 400, body: { error: { message: "x", type: "OAuthException", code: 190 } } } }));
    expect(await expired.complete(await stateFor(orgId), { code: "OLD", declined: false })).toBe("expired");
    const down = await service(happy({ "/oauth/access_token": { status: 503, body: {} } }));
    expect(await down.complete(await stateFor(orgId), { code: "CODE", declined: false })).toBe("unreachable");
    expect(await row(orgId)).toBeNull();
  });

  it("a reconnect that shares several accounts keeps the one already connected", async () => {
    const ig = await service(happy());
    expect(await ig.complete(await stateFor(orgId), { code: "CODE", declined: false })).toBe("connected");
    const several = await service(
      happy({ "/me/assigned_instagram_accounts": { status: 200, body: { data: [{ id: `${IG_ID}9`, username: "another" }, { id: IG_ID, username: "zarahijab" }] } } }),
    );
    expect(await several.complete(await stateFor(orgId, "reconnect"), { code: "CODE", declined: false })).toBe("connected");
    expect((await row(orgId))?.externalAccountId).toBe(IG_ID);
  });

  it("Instagram closed while the shop was signing in: nothing is exchanged", async () => {
    const t = happy();
    const ig = await service(t);
    vi.stubEnv("SOCIAL_CONNECT", "");
    try {
      expect(await ig.complete(await stateFor(orgId), { code: "CODE", declined: false })).toBe("unavailable");
    } finally {
      vi.stubEnv("SOCIAL_CONNECT", "instagram");
    }
    expect(t.calls).toHaveLength(0);
  });

  it("the marketplaces' daily pass and cross-shop reads never take an Instagram row", async () => {
    const { channelConnectionRepository } = await import("@server/channels/channel-connection.repository");
    const { connectionPassesRepository } = await import("@server/channels/channel-connection-passes.repository");
    const ig = await service(happy());
    await ig.complete(await stateFor(orgId), { code: "CODE", declined: false });
    expect((await channelConnectionRepository.live()).some((r) => r.channel === "instagram")).toBe(false);
    expect((await connectionPassesRepository.connectedWithTokens()).some((r) => r.channel === "instagram")).toBe(false);
    expect((await connectionPassesRepository.connectedOrgs()).some((r) => r.channel === "instagram")).toBe(false);
  });

  it("two connects for one shop at once end with one connection", async () => {
    const ig = await service(happy());
    const results = await Promise.all([ig.complete(await stateFor(orgId), { code: "A", declined: false }), ig.complete(await stateFor(orgId), { code: "B", declined: false })]);
    expect(results).toEqual(["connected", "connected"]);
    const { prisma } = await import("@server/shared/prisma");
    expect(await prisma.channelConnection.count({ where: { orgId, channel: "instagram" } })).toBe(1);
  });

  it("A2: a state signed for a marketplace is never spent on Instagram", async () => {
    const ig = await service(happy());
    expect(await ig.complete(await stateFor(orgId, "connect", "amazon"), { code: "CODE", declined: false })).toBe("expired");
    expect(await row(orgId)).toBeNull();
  });

  it("a shop without Social selling cannot start or finish a connect", async () => {
    vi.stubEnv("HOME_BRAND_ORG_ID", "");
    const { prisma } = await import("@server/shared/prisma");
    // Another suite may have switched every feature on for this fixture shop.
    await prisma.orgFeature.deleteMany({ where: { orgId: otherOrgId, feature: "social_selling" } });
    try {
      const ig = await service(happy());
      const { FeatureLockedError } = await import("@server/shared/domain-error");
      await expect(ig.start(otherOrgId, userId)).rejects.toBeInstanceOf(FeatureLockedError);
      await expect(ig.complete(await stateFor(otherOrgId), { code: "CODE", declined: false })).rejects.toBeInstanceOf(FeatureLockedError);
      expect(await row(otherOrgId)).toBeNull();
    } finally {
      vi.stubEnv("HOME_BRAND_ORG_ID", orgId);
    }
  });
});
