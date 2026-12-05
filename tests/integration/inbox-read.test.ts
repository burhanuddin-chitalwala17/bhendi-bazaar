/**
 * The inbox's reads against a real database (social-selling inbox-core unit 2): the list and its
 * order, filters, search, a thread, read state, counts, and a change feed that never skips (Q17).
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isDisposableDb } from "../helpers/test-db";
import type { FactOf } from "@server/shared/social-events/facts";

const RUN = Date.now();
const at = (minute: number) => new Date(Date.UTC(2026, 10, 25, 9, minute));
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!isDisposableDb)("inbox reads (local db)", () => {
  const orgs: string[] = [];
  let orgId = "";
  let wa = "";
  let ig = "";
  let otherOrg = "";
  let otherWa = "";

  async function db() {
    return (await import("@server/shared/prisma")).prisma;
  }
  async function read() {
    return (await import("@server/inbox/inbox-read.service")).inboxRead;
  }

  async function newShop(tag: string) {
    const prisma = await db();
    const org = await prisma.org.create({
      data: { code: `INR-${tag}-${RUN}`, handle: `inr${tag}${RUN}`.toLowerCase(), name: "Inbox read shop", email: `inr-${tag}-${RUN}@example.invalid` },
      select: { id: true },
    });
    orgs.push(org.id);
    const connect = async (channel: string) =>
      (
        await prisma.channelConnection.create({
          data: { orgId: org.id, channel, state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `${channel}-${tag}-${RUN}` },
          select: { id: true },
        })
      ).id;
    return { orgId: org.id, wa: await connect("whatsapp"), ig: await connect("instagram") };
  }

  beforeAll(async () => {
    ({ orgId, wa, ig } = await newShop("a"));
    ({ orgId: otherOrg, wa: otherWa } = await newShop("b"));
    await import("@server/inbox/inbox.sinks");
  });

  afterAll(async () => {
    const prisma = await db();
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.orgDataKey.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.org.deleteMany({ where: { id: { in: orgs } } });
  });

  async function arrive(over: Partial<FactOf<"inbound-message">>) {
    const { sinksFor } = await import("@server/shared/social-events/sinks");
    const [sink] = sinksFor("inbound-message").filter((s) => s.name.startsWith("inbox."));
    const fact: FactOf<"inbound-message"> = {
      kind: "inbound-message",
      key: `ev-${Math.random()}`,
      connectionId: wa,
      platform: "whatsapp",
      occurredAt: at(0),
      personKey: `person-${Math.random()}`,
      personScopedId: null,
      personName: "Ayesha",
      personHandle: null,
      personPhone: null,
      messageId: `wamid-${Math.random()}`,
      messageKind: "text",
      text: "Is the blue kurta in size M?",
      attachments: [],
      replyTo: null,
      buttonPayload: null,
      storyRef: null,
      productRetailerId: null,
      referral: null,
      unsupportedLabel: null,
      coordinates: null,
      ...over,
    };
    await sink.handle([fact] as never);
    const prisma = await db();
    const landed = await prisma.conversation.findFirst({ where: { connectionId: fact.connectionId, personKey: fact.personKey } });
    expect(landed).not.toBeNull();
    return landed!;
  }

  let seeded = 0;
  /** Conversations made directly, for order and paging: platform `instagram` is this block's alone. */
  async function seedRows(rows: Array<{ minute: number; needsYou?: boolean; unread?: boolean; autoAnswered?: boolean }>) {
    const prisma = await db();
    const ids: string[] = [];
    for (const row of rows) {
      const n = (seeded += 1);
      const { id } = await prisma.conversation.create({
        data: {
          orgId,
          connectionId: ig,
          platform: "instagram",
          kind: "DM",
          threadKey: `dm:seed-${n}-${RUN}`,
          personKey: `seed-${n}-${RUN}`,
          personName: `Seed ${n}`,
          lastMessageAt: at(row.minute),
          needsYou: row.needsYou ?? false,
          sortRank: row.needsYou ? 0 : 1,
          unread: row.unread ?? false,
          autoAnswered: row.autoAnswered ?? false,
        },
        select: { id: true },
      });
      ids.push(id);
    }
    return ids;
  }

  it("spec A1: a message arrives unread, the counts rise, and opening it clears it for every member", async () => {
    const inbox = await read();
    const before = await inbox.counts(orgId);
    const c = await arrive({ personKey: `a1-${RUN}`, occurredAt: at(30) });

    const page = await inbox.list(orgId, { platform: "whatsapp", filter: "unread" });
    expect(page.rows.find((row) => row.id === c.id)).toMatchObject({ unread: true, preview: "Is the blue kurta in size M?" });
    const risen = await inbox.counts(orgId);
    expect(risen.menu).toBe(before.menu + 1);
    expect(risen.platforms.find((p) => p.platform === "whatsapp")?.unread).toBe(
      (before.platforms.find((p) => p.platform === "whatsapp")?.unread ?? 0) + 1,
    );

    expect(await inbox.markRead(orgId, c.id, c.lastMessageAt)).toEqual({ unread: false });
    // Read state is the shop's: any member's next read of the list sees it read.
    expect((await inbox.list(orgId, { platform: "whatsapp", filter: "unread" })).rows.map((row) => row.id)).not.toContain(c.id);
    expect((await inbox.counts(orgId)).menu).toBe(before.menu);
  });

  it("Q3: a message newer than what the member saw keeps the conversation unread", async () => {
    const inbox = await read();
    const personKey = `q3-${RUN}`;
    const first = await arrive({ personKey, occurredAt: at(31) });
    await arrive({ personKey, occurredAt: at(32), text: "Hello?" });
    expect(await inbox.markRead(orgId, first.id, first.lastMessageAt)).toEqual({ unread: true });
  });

  it("R12: another shop's conversation is not found, for a thread, a read or a feed", async () => {
    const inbox = await read();
    const theirs = await arrive({ connectionId: otherWa, personKey: `r12-${RUN}` });
    await expect(inbox.thread(orgId, theirs.id)).rejects.toMatchObject({ status: 404 });
    await expect(inbox.markRead(orgId, theirs.id, new Date())).rejects.toMatchObject({ status: 404 });
    await expect(inbox.changes(orgId, { after: BigInt(0), conversationId: theirs.id })).rejects.toMatchObject({ status: 404 });
    expect((await inbox.list(orgId, { platform: "whatsapp" })).rows.map((row) => row.id)).not.toContain(theirs.id);
    expect((await (await db()).conversation.findUnique({ where: { id: theirs.id } }))?.unread).toBe(true);
    expect(otherOrg).not.toBe(orgId);
  });

  it("R4a: Needs you first, oldest waiting first; then the rest newest first; paged 30 at a time without a gap or a repeat", async () => {
    const inbox = await read();
    const needs = await seedRows([{ minute: 5, needsYou: true }, { minute: 2, needsYou: true }]);
    const rest = await seedRows(Array.from({ length: 33 }, (_, n) => ({ minute: 10 + (n % 20), unread: n % 3 === 0, autoAnswered: n % 5 === 0 })));

    const first = await inbox.list(orgId, { platform: "instagram" });
    expect(first.rows).toHaveLength(30);
    expect(first.next).not.toBeNull();
    const second = await inbox.list(orgId, { platform: "instagram", cursor: first.next! });
    expect(second.next).toBeNull();
    const seen = [...first.rows, ...second.rows];
    expect(new Set(seen.map((row) => row.id)).size).toBe(35);
    expect(seen.slice(0, 2).map((row) => row.id)).toEqual([needs[1], needs[0]]);
    const times = seen.slice(2).map((row) => Date.parse(row.lastMessageAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(seen.slice(2).map((row) => row.id).sort()).toEqual([...rest].sort());

    const unread = await inbox.list(orgId, { platform: "instagram", filter: "unread" });
    expect(unread.rows.every((row) => row.unread)).toBe(true);
    expect(unread.rows).toHaveLength(11);
    expect((await inbox.list(orgId, { platform: "instagram", filter: "needs-you" })).rows.map((row) => row.id)).toEqual([needs[1], needs[0]]);
    expect((await inbox.list(orgId, { platform: "instagram", filter: "auto" })).rows).toHaveLength(7);
    const counts = (await inbox.counts(orgId)).platforms.find((p) => p.platform === "instagram");
    expect(counts).toEqual({ platform: "instagram", needsYou: 2, unread: 11 });
  });

  it("R11: search finds a person by name or handle prefix, or a phone's last four, in the tab and the shop only", async () => {
    const inbox = await read();
    const zara = await arrive({ personKey: `s-zara-${RUN}`, personName: "Zarina Bano", personPhone: "+919812345678" });
    const handle = await arrive({ connectionId: ig, platform: "instagram", personKey: `s-h-${RUN}`, personName: null, personHandle: "zz_boutique" });
    await arrive({ connectionId: otherWa, personKey: `s-other-${RUN}`, personName: "Zarina Other" });

    const ids = async (platform: "whatsapp" | "instagram", q: string) => (await inbox.search(orgId, platform, q)).rows.map((row) => row.id);
    expect(await ids("whatsapp", "zari")).toEqual([zara.id]);
    expect(await ids("whatsapp", "ZARINA")).toEqual([zara.id]);
    expect(await ids("whatsapp", "5678")).toEqual([zara.id]);
    expect(await ids("whatsapp", "bano")).toEqual([]);
    expect(await ids("instagram", "zz_")).toEqual([handle.id]);
    expect(await ids("instagram", "@zz_b")).toEqual([handle.id]);
    // A wildcard is a character, not a pattern.
    expect(await ids("whatsapp", "%")).toEqual([]);
    expect(await ids("instagram", "z_")).toEqual([]);
    expect(await ids("instagram", "zari")).toEqual([]);
  });

  it("R2, R8: a thread opens its bodies, newest page first, older pages by cursor, without marking it read", async () => {
    const inbox = await read();
    const personKey = `t-${RUN}`;
    let c = await arrive({ personKey, occurredAt: at(0), text: "message 0" });
    for (let n = 1; n < 55; n += 1) c = await arrive({ personKey, occurredAt: new Date(at(0).getTime() + n * 1000), text: `message ${n}` });
    await arrive({ personKey, occurredAt: new Date(at(0).getTime() + 60_000), messageKind: "unsupported", text: null, unsupportedLabel: "View-once photo" });

    const thread = await inbox.thread(orgId, c.id);
    expect(thread.messages).toHaveLength(50);
    expect(thread.messages.at(-1)).toMatchObject({ kind: "UNSUPPORTED", label: "View-once photo", body: null });
    expect(thread.messages.at(-2)?.body).toBe("message 54");
    expect(thread.conversation.unread).toBe(true);
    const older = await inbox.thread(orgId, c.id, thread.older!);
    expect(older.older).toBeNull();
    expect(older.messages.map((m) => m.body)).toEqual(["message 0", "message 1", "message 2", "message 3", "message 4", "message 5"]);
    await expect(inbox.thread(orgId, c.id, "not-a-cursor")).rejects.toMatchObject({ status: 400 });
  });

  it("R8: a location reads as its point, never as raw JSON text", async () => {
    const prisma = await db();
    const inbox = await read();
    const c = await arrive({ personKey: `loc-${RUN}` });
    const { seal } = await import("@server/shared/seal/seal");
    const id = `loc-msg-${RUN}`;
    await prisma.message.create({
      data: {
        id,
        conversationId: c.id,
        orgId,
        direction: "IN",
        author: "PERSON",
        kind: "LOCATION",
        dedupeKey: `loc-${RUN}`,
        sentAt: at(59),
        bodySealed: await seal.seal({ orgId, table: "Message", rowId: id }, JSON.stringify({ place: "Bhendi Bazaar", latitude: 18.95, longitude: 72.83 })),
      },
    });
    const located = (await inbox.thread(orgId, c.id)).messages.find((m) => m.id === id);
    expect(located).toMatchObject({ kind: "LOCATION", body: null, location: { place: "Bhendi Bazaar", latitude: 18.95, longitude: 72.83 } });
  });

  it("D11: the feed answers what changed after the cursor, the open thread's messages too, and nothing when nothing did", async () => {
    const inbox = await read();
    const c = await arrive({ personKey: `f-${RUN}`, occurredAt: at(40) });
    const start = await inbox.cursors(orgId, c.id);
    expect(await inbox.changes(orgId, { after: BigInt(start.after) })).toBeNull();

    await arrive({ personKey: `f-${RUN}`, occurredAt: at(41), text: "Still there?" });
    const changed = await inbox.changes(orgId, { after: BigInt(start.after), conversationId: c.id, messagesAfter: BigInt(start.messagesAfter!) });
    expect(changed?.conversations.map((row) => row.id)).toEqual([c.id]);
    expect(changed?.messages.map((m) => m.body)).toEqual(["Still there?"]);
    expect(await inbox.changes(orgId, { after: BigInt(changed!.after), conversationId: c.id, messagesAfter: BigInt(changed!.messagesAfter!) })).toBeNull();

    // Marking read is a change every other member's list must see.
    await inbox.markRead(orgId, c.id, at(41));
    const marked = await inbox.changes(orgId, { after: BigInt(changed!.after) });
    expect(marked?.conversations).toMatchObject([{ id: c.id, unread: false }]);
  });

  it("R12: a fact handed again moves no change number, so the feed stays quiet", async () => {
    const inbox = await read();
    const fact = { personKey: `same-${RUN}`, messageId: `wamid-same-${RUN}`, key: `ev-same-${RUN}` };
    await arrive(fact);
    const start = await inbox.cursors(orgId);
    await arrive(fact);
    expect(await inbox.changes(orgId, { after: BigInt(start.after) })).toBeNull();
  });

  it("decisions Q23: opening a thread while a status lands on it queues behind it instead of deadlocking", async () => {
    const prisma = await db();
    const inbox = await read();
    const c = await arrive({ personKey: `q19-${RUN}`, occurredAt: at(50) });
    const message = (await prisma.message.findFirst({ where: { conversationId: c.id } }))!;
    expect(message).not.toBeNull();

    let wrote!: () => void;
    const written = new Promise<void>((resolve) => (wrote = resolve));
    // A status's order: its message first (the trigger takes the shop's lock), then its conversation.
    const status = prisma.$transaction(
      async (tx) => {
        await tx.message.update({ where: { id: message.id }, data: { errorCode: "x" } });
        wrote();
        await pause(800);
        await tx.conversation.update({ where: { id: c.id }, data: { personName: "Touched" } });
      },
      { timeout: 20_000 },
    );
    await written;
    const opened = inbox.markRead(orgId, c.id, c.lastMessageAt);
    await expect(Promise.all([status, opened])).resolves.toEqual([undefined, { unread: false }]);
  });

  it("decisions Q17: a change committed after a higher-numbered one is never skipped by the cursor", async () => {
    const prisma = await db();
    const inbox = await read();
    const slow = await arrive({ personKey: `q17-slow-${RUN}` });
    const fast = await arrive({ personKey: `q17-fast-${RUN}` });
    const start = await inbox.cursors(orgId);

    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let wrote!: () => void;
    const written = new Promise<void>((resolve) => (wrote = resolve));
    const a = prisma.$transaction(
      async (tx) => {
        await tx.conversation.update({ where: { id: slow.id }, data: { personName: "Slow" } });
        wrote();
        await held;
      },
      { timeout: 20_000 },
    );
    await written;
    const b = prisma.$transaction(async (tx) => tx.conversation.update({ where: { id: fast.id }, data: { personName: "Fast" } }), { timeout: 20_000 });
    await pause(500);

    const seen = new Set<string>();
    const mid = await inbox.changes(orgId, { after: BigInt(start.after) });
    for (const row of mid?.conversations ?? []) seen.add(row.id);
    release();
    await Promise.all([a, b]);
    const end = await inbox.changes(orgId, { after: BigInt(mid?.after ?? start.after) });
    for (const row of end?.conversations ?? []) seen.add(row.id);
    expect([...seen].sort()).toEqual([slow.id, fast.id].sort());
  });
});
