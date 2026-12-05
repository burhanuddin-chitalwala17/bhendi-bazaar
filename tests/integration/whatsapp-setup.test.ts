/**
 * Making a claimed WhatsApp number ready, and keeping its card true, against a real database with Meta
 * stubbed at the transport (connect-whatsapp unit 2, D3, D5): a re-run after a crash at any step leaves
 * one subscription, one contact sync and one PIN; a 190 at any step turns Needs reconnecting and tells
 * the shop once; a refusal fails the setup holding nothing; health facts land on the card (A5, A6).
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const RUN = Date.now();
const WABA = `30${RUN}`;
const PHONE = `40${RUN}`;

type Answer = { status: number; body: unknown };
const OK: Answer = { status: 200, body: { success: true } };
const FAIL_500: Answer = { status: 500, body: { error: { code: 2 } } };
const AUTH_190: Answer = { status: 400, body: { error: { code: 190, message: "Error validating access token" } } };
const REFUSED_100: Answer = { status: 400, body: { error: { code: 100, message: "Invalid parameter" } } };

const HEALTHY = {
  [`/${PHONE}?`]: { status: 200, body: { display_phone_number: "+91 98765 43210", verified_name: "Niqab Boutique", quality_rating: "GREEN", messaging_limit_tier: "TIER_1K" } },
  [`/${WABA}?`]: { status: 200, body: { primary_funding_id: "555" } },
} satisfies Record<string, Answer>;

/** Paths are matched in order; each answer may be a list, spent one per call, its last kept. */
function transport(answers: Record<string, Answer | Answer[]>) {
  const calls: Array<{ url: string; method: string; body: string | null }> = [];
  const fn = async (url: string, init: RequestInit) => {
    calls.push({ url, method: String(init.method), body: typeof init.body === "string" ? init.body : null });
    const key = Object.keys(answers).find((k) => url.includes(k));
    if (!key) throw new Error(`unexpected call ${url}`);
    const entry = answers[key];
    const answer = Array.isArray(entry) ? (entry.length > 1 ? entry.shift()! : entry[0]) : entry;
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": "application/json" } });
  };
  const count = (path: string, method?: string) => calls.filter((c) => c.url.includes(path) && (!method || c.method === method)).length;
  return { fn, calls, count };
}

const meta = (overrides: Record<string, Answer | Answer[]> = {}) =>
  transport({ "/subscribed_apps": OK, "/smb_app_data": OK, "/register": OK, ...HEALTHY, ...overrides });

describe.skipIf(!isDisposableDb)("WhatsApp setup and health (local db)", () => {
  let orgId = "";
  let otherOrgId = "";
  let userId = "";

  beforeAll(async () => {
    ({ orgId, otherOrgId, userId } = await ensureFixtures());
    vi.stubEnv("META_APP_ID", "1000000002");
    vi.stubEnv("META_APP_SECRET", "whatsapp-setup-secret-long");
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "whatsapp-setup-verify-token");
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
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: [orgId, otherOrgId] }, channel: "whatsapp" } });
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'social.connection-ready' AND data->'payload'->>'orgId' IN (${orgId}, ${otherOrgId})`;
  });

  afterAll(() => vi.unstubAllEnvs());

  async function services(t: ReturnType<typeof transport>) {
    const { whatsappSetupService } = await import("@server/channels/whatsapp-setup.service");
    const { whatsappConnectionService } = await import("@server/channels/whatsapp-connection.service");
    const { whatsappNumber } = await import("@server/channels/providers/meta/whatsapp-number");
    const { createGraphClient } = await import("@server/channels/providers/meta/graph-client");
    const number = whatsappNumber(createGraphClient({ transport: t.fn }));
    return { setup: whatsappSetupService(number), health: whatsappConnectionService(number) };
  }

  /** A number as the sign-up leaves it: Setting up, token sealed. */
  async function claimed(kind: "coexistence" | "cloud" = "coexistence", org = orgId, connectedAt = new Date(), phone = PHONE, waba = WABA) {
    const { prisma } = await import("@server/shared/prisma");
    const { encryptSecret } = await import("@server/shared/crypto");
    const created = await prisma.channelConnection.create({
      data: {
        orgId: org, channel: "whatsapp", state: "SETTING_UP", externalBusinessId: waba, externalPhoneId: phone,
        externalAccountKind: kind, accessToken: encryptSecret("EAAGbusiness-token-value"), connectedById: userId, connectedAt,
      },
      select: { id: true },
    });
    return created.id;
  }

  const row = async (id: string) => {
    const { prisma } = await import("@server/shared/prisma");
    return prisma.channelConnection.findUniqueOrThrow({ where: { id } });
  };

  const readyJobs = async () => {
    const { prisma } = await import("@server/shared/prisma");
    const [{ n }] = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT count(*)::bigint AS n FROM pgboss.job WHERE data->>'type' = 'social.connection-ready'
      AND data->'payload'->>'orgId' = ${orgId} AND data->'payload'->>'platform' = 'whatsapp'`;
    return Number(n);
  };

  const jobs = async (type: string, connectionId: string) => {
    const { prisma } = await import("@server/shared/prisma");
    const [{ n }] = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT count(*)::bigint AS n FROM pgboss.job WHERE data->>'type' = ${type} AND data->'payload'->>'connectionId' = ${connectionId}`;
    return Number(n);
  };

  const needsYou = async (connectionId: string) => {
    const { prisma } = await import("@server/shared/prisma");
    return prisma.notificationEvent.count({ where: { kind: "connection-needs-you", eventKey: { startsWith: `connection-needs-you:${connectionId}:` } } });
  };

  it("a coexistence number ends Connected with its health, one contact sync, and both hand-overs queued once (behaviour: Connected)", async () => {
    const t = meta();
    const { setup } = await services(t);
    const id = await claimed();
    expect(await setup.run(id)).toBe("connected");
    const stored = await row(id);
    expect(stored).toMatchObject({ state: "CONNECTED", setupCursor: "contacts", registeredPinSealed: null });
    expect(stored.contactSyncStartedAt).not.toBeNull();
    expect(stored.healthJson).toEqual({ displayNumber: "+91 98765 43210", displayName: "Niqab Boutique", quality: "GREEN", tier: "TIER_1K", paymentSet: true });
    expect(t.count("/smb_app_data")).toBe(1);
    expect(t.calls.find((c) => c.url.includes("/smb_app_data"))?.body).toContain("smb_app_state_sync");
    expect(t.count("/register")).toBe(0);
    expect(await jobs("campaigns.submit-starters", id)).toBe(1);
    expect(await jobs("channels.catalogue-begin", id)).toBe(1);
    // Posts waiting for WhatsApp are offered with the connection (post-composer Q14).
    expect(await readyJobs()).toBe(1);
    // A twin job finds it Connected and does nothing.
    expect(await setup.run(id)).toBe("gone");
    expect(await jobs("campaigns.submit-starters", id)).toBe(1);
    expect(await readyJobs()).toBe(1);
  });

  it("a crash after the contact sync resumes without subscribing or syncing again", async () => {
    const t = meta({ [`/${PHONE}?`]: [FAIL_500, HEALTHY[`/${PHONE}?`]] });
    const { setup } = await services(t);
    const id = await claimed();
    await expect(setup.run(id)).rejects.toMatchObject({ code: "unavailable" });
    expect(await row(id)).toMatchObject({ state: "SETTING_UP", setupCursor: "contacts" });
    expect(await setup.run(id)).toBe("connected");
    expect(t.count("/subscribed_apps", "POST")).toBe(1);
    expect(t.count("/smb_app_data")).toBe(1);
  });

  it("a crash while subscribing retries the subscription, then carries on once", async () => {
    const t = meta({ "/subscribed_apps": [FAIL_500, OK] });
    const { setup } = await services(t);
    const id = await claimed();
    await expect(setup.run(id)).rejects.toMatchObject({ code: "unavailable" });
    expect((await row(id)).setupCursor).toBeNull();
    expect(t.count("/smb_app_data")).toBe(0);
    expect(await setup.run(id)).toBe("connected");
    expect(t.count("/smb_app_data")).toBe(1);
  });

  it("a contact sync Meta never started (busy) is asked again; one whose answer was lost never is", async () => {
    const busy = meta({ "/smb_app_data": [{ status: 429, body: { error: { code: 4 } } }, OK] });
    const first = await services(busy);
    const id = await claimed();
    await expect(first.setup.run(id)).rejects.toMatchObject({ code: "rate_limited" });
    expect((await row(id)).contactSyncStartedAt).toBeNull();
    expect(await first.setup.run(id)).toBe("connected");
    expect(busy.count("/smb_app_data")).toBe(2);

    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelConnection.delete({ where: { id } });
    // A 500 that names no code on a call that changes something: Meta may have started it (ADR-0090).
    const lost = meta({ "/smb_app_data": { status: 500, body: {} }, [`/${PHONE}?`]: [FAIL_500, HEALTHY[`/${PHONE}?`]] });
    const second = await services(lost);
    const other = await claimed("coexistence", otherOrgId);
    await expect(second.setup.run(other)).rejects.toMatchObject({ code: "unavailable" });
    expect((await row(other)).contactSyncStartedAt).not.toBeNull();
    await second.setup.run(other);
    expect(lost.count("/smb_app_data")).toBe(1);
  });

  it("twin jobs at once start one contact sync, and a new number's twins register with one PIN", async () => {
    const t = meta();
    const { setup } = await services(t);
    const id = await claimed();
    // Twins that find the claim fresh wait for the queue's retry rather than connect without the sync.
    await Promise.allSettled([setup.run(id), setup.run(id), setup.run(id)]);
    expect(t.count("/smb_app_data")).toBe(1);
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelConnection.delete({ where: { id } });

    const cloud = meta();
    const twins = await services(cloud);
    const other = await claimed("cloud");
    await Promise.allSettled([twins.setup.run(other), twins.setup.run(other), twins.setup.run(other)]);
    const pins = new Set(cloud.calls.filter((c) => c.url.includes("/register")).map((c) => JSON.parse(c.body ?? "{}").pin as string));
    expect(pins.size).toBe(1);
  });

  /** A transport that disconnects the shop the moment Meta is asked `path`, as a member tapping Disconnect would. */
  async function disconnectingAt(path: string, id: () => string) {
    const t = meta();
    const { prisma } = await import("@server/shared/prisma");
    const fn = async (url: string, init: RequestInit) => {
      if (url.includes(path)) await prisma.channelConnection.update({ where: { id: id() }, data: { state: "DISCONNECTED", accessToken: null } });
      return t.fn(url, init);
    };
    return { t, ...(await services({ ...t, fn })) };
  }

  it("a disconnect landing while subscribing leaves no step marked and asks Meta nothing more", async () => {
    let id = "";
    const { t, setup } = await disconnectingAt("/subscribed_apps", () => id);
    id = await claimed();
    expect(await setup.run(id)).toBe("gone");
    expect(await row(id)).toMatchObject({ state: "DISCONNECTED", setupCursor: null, contactSyncStartedAt: null });
    expect(t.count("/smb_app_data")).toBe(0);
    // What the subscribe did at Meta is taken back, since no token is left to do it later.
    expect(t.count("/subscribed_apps", "DELETE")).toBe(1);
  });

  it("a disconnect landing during the health read is never turned Connected, and nothing is handed on", async () => {
    let id = "";
    const { setup } = await disconnectingAt(`/${PHONE}?`, () => id);
    id = await claimed();
    expect(await setup.run(id)).toBe("gone");
    expect(await row(id)).toMatchObject({ state: "DISCONNECTED", healthJson: null });
    expect(await jobs("channels.catalogue-begin", id)).toBe(0);
  });

  it("a twin waits while another holds a fresh sync claim; when Meta was busy the next run asks again (Q30)", async () => {
    let release: (answer: Answer) => void = () => undefined;
    const held = new Promise<Answer>((resolve) => (release = resolve));
    const t = meta();
    const fn = async (url: string, init: RequestInit) => {
      if (url.includes("/smb_app_data") && t.count("/smb_app_data") === 0) {
        t.calls.push({ url, method: String(init.method), body: null });
        const answer = await held;
        return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": "application/json" } });
      }
      return t.fn(url, init);
    };
    const { setup } = await services({ ...t, fn });
    const id = await claimed();
    const first = setup.run(id);
    await vi.waitFor(async () => expect((await row(id)).contactSyncStartedAt).not.toBeNull());
    await expect(setup.run(id)).rejects.toMatchObject({ code: "unavailable" });
    expect((await row(id)).state).toBe("SETTING_UP");
    release({ status: 429, body: { error: { code: 4 } } });
    await expect(first).rejects.toMatchObject({ code: "rate_limited" });
    expect((await row(id)).contactSyncStartedAt).toBeNull();
    expect(await setup.run(id)).toBe("connected");
    expect(t.count("/smb_app_data")).toBe(2);
  });

  it("a busy sync answered after a disconnect writes nothing to the disconnected row", async () => {
    const { prisma } = await import("@server/shared/prisma");
    let id = "";
    const t = meta();
    const fn = async (url: string, init: RequestInit) => {
      if (url.includes("/smb_app_data")) {
        await prisma.channelConnection.update({ where: { id }, data: { state: "DISCONNECTED", accessToken: null } });
        t.calls.push({ url, method: String(init.method), body: null });
        return new Response(JSON.stringify({ error: { code: 4 } }), { status: 429, headers: { "content-type": "application/json" } });
      }
      return t.fn(url, init);
    };
    const { setup } = await services({ ...t, fn });
    id = await claimed();
    await expect(setup.run(id)).rejects.toMatchObject({ code: "rate_limited" });
    expect((await row(id)).contactSyncStartedAt).not.toBeNull();
  });

  it("a sync claim left by a job that died long ago is taken as asked, never asked twice", async () => {
    const t = meta();
    const { setup } = await services(t);
    const id = await claimed();
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelConnection.update({ where: { id }, data: { setupCursor: "subscribed", contactSyncStartedAt: new Date(Date.now() - 5 * 60_000) } });
    expect(await setup.run(id)).toBe("connected");
    expect(t.count("/smb_app_data")).toBe(0);
  });

  it("a connect after a failed setup starts its setup again from the first step (Q27)", async () => {
    const t = meta({ "/register": [REFUSED_100, OK] });
    const { setup } = await services(t);
    const id = await claimed("cloud");
    expect(await setup.run(id)).toBe("failed");
    const { channelConnectionRepository } = await import("@server/channels/channel-connection.repository");
    const { encryptSecret } = await import("@server/shared/crypto");
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelConnection.update({ where: { id }, data: { setupCursor: "registered", contactSyncStartedAt: new Date(), healthJson: { quality: "RED" } } });
    await channelConnectionRepository.claimWhatsApp(prisma, {
      orgId, channel: "whatsapp", businessId: WABA, phoneId: PHONE, kind: "coexistence", accessToken: encryptSecret("EAAGbusiness-token-value"), userId, now: new Date(),
    });
    expect(await row(id)).toMatchObject({ setupCursor: null, contactSyncStartedAt: null, registeredPinSealed: null, healthJson: null });
    expect(await setup.run(id)).toBe("connected");
    expect(t.count("/subscribed_apps", "POST")).toBe(2);
    expect(t.count("/smb_app_data")).toBe(1);
  });

  it("a new number registers with one PIN, kept sealed, and the same PIN after a crash", async () => {
    const t = meta();
    const { setup } = await services(t);
    const id = await claimed("cloud");
    const { prisma } = await import("@server/shared/prisma");
    // Registered, then the job died before its mark: the re-run registers again with the same PIN.
    const health = t.fn;
    let failHealth = true;
    const crashing = { ...t, fn: async (url: string, init: RequestInit) => (failHealth && url.includes(`/${PHONE}?`) ? new Response("{}", { status: 500 }) : health(url, init)) };
    const crashed = await services(crashing);
    await expect(crashed.setup.run(id)).rejects.toBeDefined();
    const sealed = (await row(id)).registeredPinSealed;
    expect(sealed).toMatch(/^v\d+:/);
    await prisma.channelConnection.update({ where: { id }, data: { setupCursor: "subscribed" } });
    failHealth = false;
    expect(await setup.run(id)).toBe("connected");
    const pins = t.calls.filter((c) => c.url.includes("/register")).map((c) => JSON.parse(c.body ?? "{}").pin as string);
    expect(pins).toHaveLength(2);
    expect(pins[0]).toMatch(/^\d{6}$/);
    expect(pins[1]).toBe(pins[0]);
    expect(t.count("/smb_app_data")).toBe(0);
    expect(JSON.stringify(await row(id))).not.toContain(`"${pins[0]}"`);
  });

  for (const step of ["/subscribed_apps", "/smb_app_data", `/${PHONE}?`, `/${WABA}?`]) {
    it(`a 190 at ${step} turns Needs reconnecting and tells the shop once`, async () => {
      const t = meta({ [step]: AUTH_190 });
      const { setup } = await services(t);
      const id = await claimed();
      expect(await setup.run(id)).toBe("needs_reconnect");
      expect(await row(id)).toMatchObject({ state: "NEEDS_RECONNECT", lastErrorCode: "revoked" });
      expect(await needsYou(id)).toBe(1);
      expect(await setup.run(id)).toBe("gone");
      expect(await needsYou(id)).toBe(1);
    });
  }

  it("a 190 while registering a new number turns Needs reconnecting", async () => {
    const { setup } = await services(meta({ "/register": AUTH_190 }));
    const id = await claimed("cloud");
    expect(await setup.run(id)).toBe("needs_reconnect");
  });

  it("a refusal fails the setup holding nothing; the number is free for another shop (R6, Q27)", async () => {
    const t = meta({ "/register": REFUSED_100 });
    const { setup } = await services(t);
    const id = await claimed("cloud");
    expect(await setup.run(id)).toBe("failed");
    expect(await row(id)).toMatchObject({ state: "SETUP_FAILED", accessToken: null, registeredPinSealed: null, lastErrorCode: "setup_failed" });
    expect(t.count("/subscribed_apps", "DELETE")).toBe(1);
    expect(await jobs("campaigns.submit-starters", id)).toBe(0);
    const { connectionPassesRepository } = await import("@server/channels/channel-connection-passes.repository");
    expect(await connectionPassesRepository.socialRoutes("whatsapp", [PHONE])).toEqual([]);
    await expect(claimed("coexistence", otherOrgId)).resolves.toBeTruthy();
  });

  it("a temporary failure past the give-up time fails the setup rather than retrying", async () => {
    const { setup } = await services(meta({ "/subscribed_apps": FAIL_500 }));
    const id = await claimed("coexistence", orgId, new Date(Date.now() - 31 * 60_000));
    expect(await setup.run(id)).toBe("failed");
  });

  it("a disconnect mid-setup stops it", async () => {
    const t = meta();
    const { setup } = await services(t);
    const id = await claimed();
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelConnection.update({ where: { id }, data: { state: "DISCONNECTED", accessToken: null } });
    expect(await setup.run(id)).toBe("gone");
    expect(t.calls).toHaveLength(0);
  });

  it("a shop without Social selling has its setup ended, nothing kept", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const id = await claimed();
    const { setup } = await services(meta());
    // The fixture shop is shared with suites running alongside: its switch is off only for this one run.
    await prisma.orgFeature.update({ where: { orgId_feature: { orgId, feature: "social_selling" } }, data: { enabled: false } });
    const outcome = await setup.run(id).finally(() =>
      prisma.orgFeature.update({ where: { orgId_feature: { orgId, feature: "social_selling" } }, data: { enabled: true } }),
    );
    expect(outcome).toBe("failed");
  });

  it("A5: a number without a payment method is Connected, and says so", async () => {
    const { setup } = await services(meta({ [`/${WABA}?`]: { status: 200, body: { id: WABA } } }));
    const id = await claimed();
    expect(await setup.run(id)).toBe("connected");
    expect((await row(id)).healthJson).toMatchObject({ paymentSet: false });
  });

  it("A6: an offboarded notice turns the card Needs reconnecting and tells the shop once", async () => {
    const { setup } = await services(meta());
    const id = await claimed();
    await setup.run(id);
    await import("@server/channels/channels.sinks");
    const { sinksFor } = await import("@server/shared/social-events/sinks");
    const sink = sinksFor("account-update").find((s) => s.name === "channels.connection-health")!;
    const fact = { kind: "account-update" as const, key: `k${RUN}`, connectionId: id, platform: "whatsapp" as const, occurredAt: new Date(), event: "offboarded" as const, detail: null };
    await sink.handle([fact]);
    await sink.handle([fact]);
    expect(await row(id)).toMatchObject({ state: "NEEDS_RECONNECT", lastErrorCode: "offboarded" });
    expect(await needsYou(id)).toBe(1);
    const { connectionHealth } = await import("@server/channels/connection-health.service");
    expect(await connectionHealth.stillNeedsYou([{ connectionId: id }])).toEqual([true]);
  });

  it("a quality notice re-reads the number's health onto the card", async () => {
    const { setup, health } = await services(meta());
    const id = await claimed();
    await setup.run(id);
    const low = meta({ [`/${PHONE}?`]: { status: 200, body: { quality_rating: "RED", verified_name: "Niqab Boutique" } } });
    vi.stubGlobal("fetch", low.fn);
    try {
      await import("@server/channels/channels.sinks");
      const { sinksFor } = await import("@server/shared/social-events/sinks");
      const sink = sinksFor("account-update").find((s) => s.name === "channels.connection-health")!;
      await sink.handle([{ kind: "account-update", key: `q${RUN}`, connectionId: id, platform: "whatsapp", occurredAt: new Date(), event: "quality-changed", detail: "TIER_1K" }]);
    } finally {
      vi.unstubAllGlobals();
    }
    expect((await row(id)).healthJson).toMatchObject({ quality: "RED" });
    expect(await row(id)).toMatchObject({ state: "CONNECTED" });
    expect(await health.refresh("missing")).toBe("gone");
  });

  it("the daily pass reads health, turns a lost token Needs reconnecting, and ends a setup whose job was lost", async () => {
    const good = await services(meta());
    const id = await claimed();
    await good.setup.run(id);
    const stuck = await claimed("coexistence", otherOrgId, new Date(Date.now() - 7 * 3_600_000), `41${RUN}`, `31${RUN}`);
    const { health } = await services(meta({ [`/${PHONE}?`]: AUTH_190 }));
    const summary = await health.maintain(async () => false);
    expect(summary).toMatchObject({ needsReconnect: 1, setupEnded: 1 });
    expect(await row(id)).toMatchObject({ state: "NEEDS_RECONNECT" });
    expect(await row(stuck)).toMatchObject({ state: "SETUP_FAILED", accessToken: null });
    const { connectionHealth } = await import("@server/channels/connection-health.service");
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelConnection.update({ where: { id }, data: { state: "DISCONNECTED", accessToken: null } });
    expect(await connectionHealth.stillNeedsYou([{ connectionId: id }])).toEqual([false]);
  });
});
