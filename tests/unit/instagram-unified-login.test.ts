import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGraphClient, type GraphTransport } from "@server/channels/providers/meta/graph-client";
import { instagramLogin } from "@server/channels/providers/meta/instagram-login";

/** Instagram on Unified login (connect-instagram D6): Facebook Login for Business, graph.facebook.com, the account by id. */

const REDIRECT = "https://dev.example.com/api/channels/instagram/callback";

function withTransport(answer: (url: URL, init: RequestInit) => unknown) {
  const seen: { url: URL; init: RequestInit }[] = [];
  const transport: GraphTransport = async (raw, init) => {
    const url = new URL(raw);
    seen.push({ url, init });
    return Response.json(answer(url, init));
  };
  return { seen, login: instagramLogin(createGraphClient({ transport, appSecret: () => "meta-secret-long-enough" })) };
}

describe("Instagram on Unified login (connect-instagram D6)", () => {
  beforeEach(() => {
    vi.stubEnv("META_APP_ID", "1234567890");
    vi.stubEnv("META_APP_SECRET", "meta-secret-long-enough");
    vi.stubEnv("META_INSTAGRAM_CONFIG_ID", "9876543210");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("sends the shop to Facebook Login for Business with Instagram's configuration, Log in with Instagram always offered", () => {
    const { login } = withTransport(() => ({}));
    const url = new URL(login.consentUrl("STATE", REDIRECT));
    expect(url.origin + url.pathname).toBe("https://www.facebook.com/dialog/oauth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "1234567890",
      config_id: "9876543210",
      redirect_uri: REDIRECT,
      response_type: "code",
      prompt: "login",
      state: "STATE",
    });
  });

  it("exchanges the code with the Meta app's id and secret, and keeps a token that never expires", async () => {
    const { seen, login } = withTransport(() => ({ access_token: "EAAbusiness-token" }));
    const grant = await login.exchange("CODE", REDIRECT);
    expect(grant).toEqual({ accessToken: "EAAbusiness-token", expiresAt: null });
    const { url } = seen[0];
    expect(url.host).toBe("graph.facebook.com");
    expect(url.pathname).toMatch(/\/oauth\/access_token$/);
    expect(url.searchParams.get("client_id")).toBe("1234567890");
    expect(url.searchParams.get("redirect_uri")).toBe(REDIRECT);
    expect(url.searchParams.get("code")).toBe("CODE");
  });

  it("dates a token the configuration gave a life to", async () => {
    const { login } = withTransport(() => ({ access_token: "EAAbusiness-token", expires_in: 3600 }));
    const now = new Date("2026-12-05T10:00:00Z");
    expect((await login.exchange("CODE", REDIRECT, now)).expiresAt?.toISOString()).toBe("2026-12-05T11:00:00.000Z");
  });

  it("reads the accounts the shop shared, then addresses each call to the account, never /me", async () => {
    const { seen, login } = withTransport((url) =>
      url.pathname.endsWith("/assigned_instagram_accounts")
        ? { data: [{ id: "17841400000000001", username: "kurta_house" }] }
        : url.pathname.endsWith("/subscribed_apps")
          ? { success: true }
          : { id: "17841400000000001", username: "kurta_house" },
    );
    expect(await login.assigned("EAAtoken-long")).toEqual([{ accountId: "17841400000000001", username: "kurta_house" }]);
    const access = { token: "EAAtoken-long", accountId: "17841400000000001" };
    expect(await login.account(access)).toEqual({ accountId: "17841400000000001", username: "kurta_house" });
    await login.subscribe(access);
    await login.unsubscribe(access);
    expect(seen.map((s) => `${s.init.method} ${s.url.pathname}`)).toEqual([
      "GET /v26.0/me/assigned_instagram_accounts",
      "GET /v26.0/17841400000000001",
      "POST /v26.0/17841400000000001/subscribed_apps",
      "DELETE /v26.0/17841400000000001/subscribed_apps",
    ]);
    expect(seen[2].url.searchParams.get("subscribed_fields")).toBe("comments,messages,messaging_postbacks,messaging_seen,message_reactions");
    for (const { url } of seen) expect(url.searchParams.has("appsecret_proof")).toBe(true);
  });

  it("answers no account when the shop shared none, which is how a personal account comes back", async () => {
    const { login } = withTransport(() => ({ data: [] }));
    expect(await login.assigned("EAAtoken-long")).toEqual([]);
  });
});
