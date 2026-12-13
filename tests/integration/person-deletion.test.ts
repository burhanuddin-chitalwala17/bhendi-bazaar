/**
 * A person who writes to us to be deleted (privacy policy §8): by their Instagram username or WhatsApp number,
 * their chats go from every shop, and on WhatsApp their contacts and consent go too, leaving the phone hash.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isDisposableDb } from "../helpers/test-db";

const RUN = Date.now();
const PHONE = `+91${String(RUN).slice(-10)}`;

describe.skipIf(!isDisposableDb)("forgetting a person who wrote to us (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let intake: typeof import("@server/inbox/inbox-intake.service").inboxIntake;
  let personDeletion: typeof import("@server/channels/person-deletion.service").personDeletion;
  const orgs: string[] = [];
  const conn: Record<"instagram" | "whatsapp", string[]> = { instagram: [], whatsapp: [] };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ inboxIntake: intake } = await import("@server/inbox/inbox-intake.service"));
    // What the worker and the script load: each domain's forgetter and finder.
    await import("@server/inbox/inbox.jobs");
    await import("@server/audience/audience.jobs");
    await import("@server/automations/automations.jobs");
    ({ personDeletion } = await import("@server/channels/person-deletion.service"));
    for (const tag of ["a", "b"]) {
      const org = await prisma.org.create({
        data: { code: `PDL-${tag}-${RUN}`, handle: `pdl${tag}${RUN}`, name: "Deletion shop", email: `pdl-${tag}-${RUN}@example.invalid` },
        select: { id: true },
      });
      orgs.push(org.id);
      for (const channel of ["instagram", "whatsapp"] as const) {
        const row = await prisma.channelConnection.create({
          data: { orgId: org.id, channel, state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `PDL-${channel}-${tag}-${RUN}`, externalPhoneId: `PDL-PH-${tag}-${RUN}` },
          select: { id: true },
        });
        conn[channel].push(row.id);
      }
    }
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'orgId' = ANY($1::text[])`, orgs);
    await prisma.conversation.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.stopMarker.deleteMany({ where: { sender: { in: orgs } } });
    await prisma.consent.deleteMany({ where: { sender: { in: orgs } } });
    await prisma.contact.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.orgDataKey.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.org.deleteMany({ where: { id: { in: orgs } } });
  });

  async function writes(platform: "instagram" | "whatsapp", connectionId: string, person: { key: string; handle?: string; phone?: string }) {
    await intake.messages(
      [
        {
          kind: "inbound-message", key: `ev-${randomUUID()}`, connectionId, platform, occurredAt: new Date(),
          personKey: person.key, personScopedId: person.key, personName: null, personHandle: person.handle ?? null, personPhone: person.phone ?? null,
          attachments: [], replyTo: null, buttonPayload: null, storyRef: null, productRetailerId: null, referral: null, unsupportedLabel: null, coordinates: null,
          messageId: `in-${randomUUID()}`, messageKind: "text", text: "hello",
        },
      ],
      true,
    );
  }
  const threadsOf = (platform: string, personKey: string) => prisma.conversation.count({ where: { platform, personKey } });

  it("an Instagram username finds the person in every shop, whatever case they type, and their chats go", async () => {
    const handle = `buyer_${RUN}`;
    // Instagram's ids are scoped to each shop: one person, two ids.
    await writes("instagram", conn.instagram[0], { key: `IGSID-a-${RUN}`, handle });
    await writes("instagram", conn.instagram[1], { key: `IGSID-b-${RUN}`, handle });
    await writes("instagram", conn.instagram[0], { key: `IGSID-other-${RUN}`, handle: `someone_else_${RUN}` });

    expect(await personDeletion.forgetByContact({ platform: "instagram", handle: handle.toUpperCase() })).toEqual({ found: 2, ids: 2 });
    expect(await threadsOf("instagram", `IGSID-a-${RUN}`)).toBe(0);
    expect(await threadsOf("instagram", `IGSID-b-${RUN}`)).toBe(0);
    expect(await threadsOf("instagram", `IGSID-other-${RUN}`)).toBe(1);
  });

  it("a WhatsApp number takes their chats, contacts and consent in every shop, and leaves the hash that keeps them out", async () => {
    const { audienceService } = await import("@server/audience/audience.service");
    await writes("whatsapp", conn.whatsapp[0], { key: PHONE, phone: PHONE });
    await writes("whatsapp", conn.whatsapp[1], { key: `BSUID-${RUN}`, phone: PHONE });
    for (const orgId of orgs) {
      const contact = await prisma.contact.create({ data: { orgId, name: null, phoneE164: PHONE, source: "ORDER" }, select: { id: true } });
      await audienceService.recordOptIn({ sender: orgId, contactId: contact.id, channel: "WHATSAPP", source: "CHAT_KEYWORD", evidence: { messageId: `pdl-${orgId}` } });
    }

    expect(await personDeletion.forgetByContact({ platform: "whatsapp", phoneE164: PHONE })).toEqual({ found: 2, ids: 2 });
    expect(await threadsOf("whatsapp", PHONE)).toBe(0);
    expect(await threadsOf("whatsapp", `BSUID-${RUN}`)).toBe(0);
    expect(await prisma.contact.count({ where: { phoneE164: PHONE } })).toBe(0);
    expect(await prisma.consent.count({ where: { sender: { in: orgs } } })).toBe(0);
    expect(await prisma.stopMarker.count({ where: { sender: { in: orgs } } })).toBeGreaterThan(0);
    expect(await audienceService.forgottenAmong(orgs[0], [PHONE])).toEqual(new Set([PHONE]));
  });

  it("a person nobody has heard from forgets nothing, and says so", async () => {
    expect(await personDeletion.forgetByContact({ platform: "instagram", handle: `never_wrote_${RUN}` })).toEqual({ found: 0, ids: 0 });
  });
});
