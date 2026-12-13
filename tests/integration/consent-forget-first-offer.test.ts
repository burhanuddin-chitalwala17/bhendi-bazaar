/**
 * social-selling/consent-core unit 3 against a real schema: the first-offer claim (D5, Q11), a
 * deletion request and its stop marker (D6, Q10), and consent retention (D6).
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const YEAR_MS = 365 * 86_400_000;

describe.skipIf(!isDisposableDb)("consent core: first offer, deletion, retention (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let T: typeof import("@server/audience/consent.types");
  let phoneHash: typeof import("@server/audience/phone-hash").phoneHash;

  const stamp = `cf${Date.now().toString(36)}`;
  let shopA: string;
  let shopB: string;
  let n = 0;

  const phone = () => `+9197${String(Date.now()).slice(-6)}${String(++n).padStart(2, "0")}`;
  const makeContact = (orgId: string, extra: { phoneE164?: string | null; bsuid?: string | null } = {}) =>
    prisma.contact.create({
      data: { orgId, phoneE164: phone(), source: T.CONTACT_SOURCE.PHONE_SYNC, ...extra },
      select: { id: true, phoneE164: true },
    });
  const optIn = (sender: string, contactId: string, channel: import("@server/audience/consent.types").ConsentChannel = T.CONSENT_CHANNEL.WHATSAPP) =>
    audience.recordOptIn({ sender, contactId, channel, source: T.CONSENT_SOURCE.CHAT_KEYWORD, evidence: { messageId: `${stamp}-${++n}` } });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    T = await import("@server/audience/consent.types");
    ({ phoneHash } = await import("@server/audience/phone-hash"));
    ({ orgId: shopA, otherOrgId: shopB } = await ensureFixtures());
  });

  afterAll(async () => {
    await prisma.contact.deleteMany({ where: { orgId: { in: [shopA, shopB] }, phoneE164: { startsWith: "+9197" } } });
    await prisma.contact.deleteMany({ where: { orgId: { in: [shopA, shopB] }, bsuid: { startsWith: stamp } } });
    await prisma.stopMarker.deleteMany({ where: { sender: { in: [shopA, shopB, "PLATFORM"] }, at: { gte: new Date(Date.now() - 3_600_000) } } });
  });

  describe("first offer (D5, Q11)", () => {
    it("claims a Not yet contact once; a second first offer is refused (spec A3)", async () => {
      const c = await makeContact(shopA);
      expect(await audience.claimFirstOffer(shopA, c.id)).toBe(true);
      expect(await audience.claimFirstOffer(shopA, c.id)).toBe(false);
      expect((await prisma.contact.findUniqueOrThrow({ where: { id: c.id } })).firstOfferAt).not.toBeNull();
    });

    it("lets only one of many racing claims win (Q11: never sent another)", async () => {
      const c = await makeContact(shopA);
      const wins = await Promise.all(Array.from({ length: 8 }, () => audience.claimFirstOffer(shopA, c.id)));
      expect(wins.filter(Boolean)).toHaveLength(1);
    });

    it("refuses a contact who already answered on WhatsApp, or another shop's contact (R1, R6)", async () => {
      const opted = await makeContact(shopA);
      await optIn(shopA, opted.id);
      expect(await audience.claimFirstOffer(shopA, opted.id)).toBe(false);

      const stopped = await makeContact(shopA);
      await audience.recordStop({ sender: shopA, contactId: stopped.id, channel: T.CONSENT_CHANNEL.WHATSAPP, source: T.CONSENT_SOURCE.CHAT_KEYWORD, evidence: { messageId: `${stamp}-s` } });
      expect(await audience.claimFirstOffer(shopA, stopped.id)).toBe(false);

      const atA = await makeContact(shopA);
      expect(await audience.claimFirstOffer(shopB, atA.id)).toBe(false);
      expect((await prisma.contact.findUniqueOrThrow({ where: { id: atA.id } })).firstOfferAt).toBeNull();
    });

    it("still claims a contact whose only consent is email or the platform's", async () => {
      const c = await makeContact(shopA);
      await optIn(T.PLATFORM_SENDER, c.id);
      expect(await audience.claimFirstOffer(shopA, c.id)).toBe(true);
    });
  });

  describe("deletion request (D6, Q10)", () => {
    it("removes the person from every shop and leaves only the stop marker (spec A5)", async () => {
      const number = phone();
      const atA = await makeContact(shopA, { phoneE164: number });
      const atB = await makeContact(shopB, { phoneE164: number, bsuid: `${stamp}-b1` });
      await optIn(shopA, atA.id);
      await optIn(T.PLATFORM_SENDER, atB.id, T.CONSENT_CHANNEL.EMAIL);
      const bystander = await makeContact(shopA);

      const result = await audience.forgetPerson({ phoneE164: number });
      expect(result.contacts).toBe(2);

      expect(await prisma.contact.count({ where: { id: { in: [atA.id, atB.id] } } })).toBe(0);
      expect(await prisma.consentEvent.count({ where: { contactId: { in: [atA.id, atB.id] } } })).toBe(0);
      expect(await prisma.consent.count({ where: { contactId: { in: [atA.id, atB.id] } } })).toBe(0);
      expect(await prisma.contact.count({ where: { id: bystander.id } })).toBe(1);

      const markers = await prisma.stopMarker.findMany({ where: { phoneHash: phoneHash(number) } });
      expect(markers.map((m) => `${m.sender}/${m.channel}`).sort()).toEqual(
        [shopA, shopB, T.PLATFORM_SENDER].flatMap((s) => [`${s}/${T.CONSENT_CHANNEL.EMAIL}`, `${s}/${T.CONSENT_CHANNEL.WHATSAPP}`]).sort(),
      );
      // The marker names nobody: no column holds the number.
      expect(JSON.stringify(markers)).not.toContain(number.slice(1));

      expect(await audience.forgottenAmong(shopA, [number, bystander.phoneE164!])).toEqual(new Set([number]));
      expect(await audience.forgottenAmong(shopB, [number])).toEqual(new Set([number]));
    });

    it("finds a contact known only by its business-scoped id, leaves a marker for it, and is idempotent", async () => {
      const c = await makeContact(shopA, { phoneE164: null, bsuid: `${stamp}-b2` });
      expect(await audience.forgetPerson({ bsuid: `${stamp}-b2` })).toEqual({ contacts: 1, markers: 2 });
      expect(await prisma.contact.count({ where: { id: c.id } })).toBe(0);
      expect(await audience.isForgottenBsuid(shopA, `${stamp}-b2`)).toBe(true);
      expect(await audience.isForgottenBsuid(shopB, `${stamp}-b2`)).toBe(false);
      expect(await audience.forgetPerson({ bsuid: `${stamp}-b2` })).toEqual({ contacts: 0, markers: 0 });
    });

    it("follows a business-scoped id to the person's phone at every other shop (spec A5)", async () => {
      const number = phone();
      const atA = await makeContact(shopA, { phoneE164: number, bsuid: `${stamp}-b3` });
      const atB = await makeContact(shopB, { phoneE164: number });
      expect((await audience.forgetPerson({ bsuid: `${stamp}-b3` })).contacts).toBe(2);
      expect(await prisma.contact.count({ where: { id: { in: [atA.id, atB.id] } } })).toBe(0);
      expect(await audience.forgottenAmong(shopB, [number, "09812345678"])).toEqual(new Set([number]));
    });

    it("follows a phone to the same person's other record under their business-scoped id (hazard: two ids at one shop)", async () => {
      const number = phone();
      await makeContact(shopA, { phoneE164: number, bsuid: `${stamp}-b4` });
      const idOnly = await makeContact(shopB, { phoneE164: null, bsuid: `${stamp}-b4` });
      expect((await audience.forgetPerson({ phoneE164: number })).contacts).toBe(2);
      expect(await prisma.contact.count({ where: { id: idOnly.id } })).toBe(0);
    });

    it("refuses a request that names nobody", async () => {
      await expect(audience.forgetPerson({})).rejects.toThrow(/names a phone/);
    });
  });

  describe("retention (D6, R8)", () => {
    it("deletes the history of a contact whose last change is past three years, and keeps a newer one's", async () => {
      const now = new Date();
      const old = await makeContact(shopA);
      const mixed = await makeContact(shopA);
      await optIn(shopA, old.id);
      await optIn(shopA, mixed.id);
      await audience.recordStop({ sender: shopA, contactId: mixed.id, channel: T.CONSENT_CHANNEL.WHATSAPP, source: T.CONSENT_SOURCE.CHAT_KEYWORD, evidence: { messageId: `${stamp}-r` } });
      const longAgo = new Date(now.getTime() - 3 * YEAR_MS - 10 * 86_400_000); // past three calendar years, leap day or not
      await prisma.consentEvent.updateMany({ where: { contactId: old.id }, data: { at: longAgo } });
      // The mixed contact's first change is old, its last is recent: all of its history stays.
      const first = await prisma.consentEvent.findFirstOrThrow({ where: { contactId: mixed.id, change: T.CONSENT_CHANGE.OPT_IN } });
      await prisma.consentEvent.update({ where: { id: first.id }, data: { at: longAgo } });

      const deleted = await audience.retention(now);
      expect(deleted).toBeGreaterThanOrEqual(1);
      expect(await prisma.consentEvent.count({ where: { contactId: old.id } })).toBe(0);
      expect(await prisma.consent.count({ where: { contactId: old.id } })).toBe(0);
      expect(await prisma.contact.count({ where: { id: old.id } })).toBe(1);
      expect(await prisma.consentEvent.count({ where: { contactId: mixed.id } })).toBe(2);
      expect(await audience.may(shopA, mixed.id, T.CONSENT_CHANNEL.WHATSAPP)).toEqual({ yes: false, reason: T.MAY_REASON.STOPPED });
    });

    it("keeps an old STOP standing after its history goes, so no upload or first offer revives it (R5, Q16)", async () => {
      const now = new Date();
      const c = await makeContact(shopA);
      await optIn(shopA, c.id);
      await audience.recordStop({ sender: shopA, contactId: c.id, channel: T.CONSENT_CHANNEL.WHATSAPP, source: T.CONSENT_SOURCE.CHAT_KEYWORD, evidence: { messageId: `${stamp}-r2` } });
      await prisma.consentEvent.updateMany({ where: { contactId: c.id }, data: { at: new Date(now.getTime() - 4 * YEAR_MS) } });

      await audience.retention(now);
      const left = await prisma.consentEvent.findMany({ where: { contactId: c.id } });
      expect(left.map((e) => e.change)).toEqual([T.CONSENT_CHANGE.STOP]);
      expect(await audience.may(shopA, c.id, T.CONSENT_CHANNEL.WHATSAPP)).toEqual({ yes: false, reason: T.MAY_REASON.STOPPED });
      const upload = await audience.recordOptIn({ sender: shopA, contactId: c.id, channel: T.CONSENT_CHANNEL.WHATSAPP, source: T.CONSENT_SOURCE.FILE_UPLOAD, evidence: { file: "old.csv" } });
      expect(upload.changed).toBe(false);
      expect(await audience.claimFirstOffer(shopA, c.id)).toBe(false);
    });
  });
});
