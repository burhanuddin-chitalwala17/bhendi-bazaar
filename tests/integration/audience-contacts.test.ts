/**
 * social-selling/audience unit 1 against a real schema: the Audience page's figures, chips, search and
 * masked rows, and Show, which returns a number only with its view recorded (R1, R6, R7; A5).
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("audience contacts (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let view: typeof import("@server/audience/audience-view.service").audienceView;
  let T: typeof import("@server/audience/consent.types");
  let V: typeof import("@server/audience/audience-view.types");
  let NotFoundError: typeof import("@server/shared/domain-error").NotFoundError;

  const stamp = `ac${Date.now().toString(36)}`;
  // A fresh shop per run: the page counts every contact the shop has.
  let shop: string;
  let other: string;
  let userId: string;
  let n = 0;
  const phone = () => `+9197${String(Date.now()).slice(-6)}${String(++n).padStart(2, "0")}`;

  const contact = (orgId: string, name: string | null, source = "ORDER") =>
    prisma.contact.create({ data: { orgId, name, phoneE164: phone(), source }, select: { id: true, phoneE164: true } });
  const optIn = (orgId: string, contactId: string, channel: "WHATSAPP" | "EMAIL") =>
    audience.recordOptIn({ sender: orgId, contactId, channel, source: T.CONSENT_SOURCE.CHAT_KEYWORD, evidence: { messageId: `${stamp}-${++n}` } });
  const stop = (orgId: string, contactId: string, channel: "WHATSAPP" | "EMAIL") =>
    audience.recordStop({ sender: orgId, contactId, channel, source: T.CONSENT_SOURCE.CHAT_KEYWORD, evidence: { messageId: `${stamp}-${++n}` } });

  let ayesha: { id: string; phoneE164: string | null };
  let bilal: { id: string; phoneE164: string | null };
  let chand: { id: string; phoneE164: string | null };
  let dana: { id: string; phoneE164: string | null };
  let esa: { id: string; phoneE164: string | null };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    ({ audienceView: view } = await import("@server/audience/audience-view.service"));
    T = await import("@server/audience/consent.types");
    V = await import("@server/audience/audience-view.types");
    ({ NotFoundError } = await import("@server/shared/domain-error"));
    const fixtures = await ensureFixtures();
    userId = fixtures.userId;
    other = fixtures.otherOrgId;
    shop = (await prisma.org.create({ data: { code: stamp.toUpperCase(), handle: stamp, name: "Audience Shop", email: `${stamp}@example.invalid` }, select: { id: true } })).id;

    ayesha = await contact(shop, "Ayesha Khan");
    bilal = await contact(shop, "Bilal");
    chand = await contact(shop, "Chand", "PHONE_SYNC");
    dana = await contact(shop, null, "PHONE_SYNC");
    esa = await contact(shop, "Esa");
    await optIn(shop, ayesha.id, "WHATSAPP");
    await optIn(shop, ayesha.id, "EMAIL");
    await optIn(shop, bilal.id, "EMAIL");
    await optIn(shop, chand.id, "WHATSAPP");
    await stop(shop, chand.id, "WHATSAPP");
    // Stopped on one channel but opted in on the other: Opted in, not Stopped (Q24).
    await optIn(shop, esa.id, "WHATSAPP");
    await stop(shop, esa.id, "WHATSAPP");
    await optIn(shop, esa.id, "EMAIL");
    // Another shop's consent for the same person never counts here (R1).
    const elsewhere = await prisma.contact.create({ data: { orgId: other, phoneE164: dana.phoneE164, source: "ORDER" }, select: { id: true } });
    await optIn(other, elsewhere.id, "WHATSAPP");
  });

  afterAll(async () => {
    await prisma.adminLog.deleteMany({ where: { resource: "Contact", resourceId: { in: [ayesha.id, bilal.id, chand.id, dana.id, esa.id] } } });
    await prisma.contact.deleteMany({ where: { orgId: other, phoneE164: { startsWith: "+9197" } } });
    await prisma.org.delete({ where: { id: shop } });
  });

  it("counts who can get offers on each channel, this shop's consents only (R1)", async () => {
    expect(await view.figures(shop)).toEqual({ whatsapp: 1, email: 3, contacts: 5 });
  });

  it("filters by chip: opted in on any channel, stopped with none, not yet with no answer (R1, Q24)", async () => {
    const names = async (chip: string) => (await view.page(shop, { chip: chip as never })).rows.map((r) => r.name).sort();
    expect(await names(V.AUDIENCE_CHIP.ALL)).toHaveLength(5);
    expect(await names(V.AUDIENCE_CHIP.OPTED_IN)).toEqual(["Ayesha Khan", "Bilal", "Esa"]);
    expect(await names(V.AUDIENCE_CHIP.STOPPED)).toEqual(["Chand"]);
    expect(await names(V.AUDIENCE_CHIP.NOT_YET)).toEqual([null]);
  });

  it("shows only the last four digits of a number, and each channel's state (R6, Q19)", async () => {
    const { rows } = await view.page(shop, { chip: V.AUDIENCE_CHIP.OPTED_IN, q: "ayesha" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: ayesha.id, phoneLast4: ayesha.phoneE164!.slice(-4), whatsapp: T.CONSENT_STATE.OPTED_IN, email: T.CONSENT_STATE.OPTED_IN });
    expect(JSON.stringify(rows)).not.toContain(ayesha.phoneE164!.slice(0, -4));
  });

  it("finds a contact by the last four digits of the number", async () => {
    const { rows, total } = await view.page(shop, { chip: V.AUDIENCE_CHIP.ALL, q: bilal.phoneE164!.slice(-4) });
    expect(rows.map((r) => r.id)).toContain(bilal.id);
    expect(total).toBe(rows.length);
  });

  it("pages the rows and says how many there are", async () => {
    const first = await view.page(shop, { chip: V.AUDIENCE_CHIP.ALL, page: 1, pageSize: 3 });
    const second = await view.page(shop, { chip: V.AUDIENCE_CHIP.ALL, page: 2, pageSize: 3 });
    expect(first.total).toBe(5);
    expect([...first.rows, ...second.rows].map((r) => r.id).sort()).toEqual([ayesha.id, bilal.id, chand.id, dana.id, esa.id].sort());
  });

  it("shows a masked number in full on Show, and records the view (spec A5)", async () => {
    expect(await view.revealNumber(shop, userId, ayesha.id)).toBe(ayesha.phoneE164);
    const logged = await prisma.adminLog.findMany({ where: { resource: "Contact", resourceId: ayesha.id, action: V.NUMBER_VIEWED } });
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ adminId: userId, metadata: { orgId: shop } });
  });

  it("never shows another shop's contact's number, and records nothing (R1)", async () => {
    await expect(view.revealNumber(other, userId, ayesha.id)).rejects.toBeInstanceOf(NotFoundError);
    const logged = await prisma.adminLog.count({ where: { resource: "Contact", resourceId: ayesha.id, metadata: { path: ["orgId"], equals: other } } });
    expect(logged).toBe(0);
  });

  it("gives a contact's detail with its channels and history, the number masked (R6)", async () => {
    const detail = await view.contact(shop, chand.id);
    expect(detail).toMatchObject({ id: chand.id, phoneLast4: chand.phoneE164!.slice(-4), whatsapp: T.CONSENT_STATE.STOPPED, email: null });
    expect(detail.history.map((h) => h.change)).toEqual([T.CONSENT_CHANGE.STOP, T.CONSENT_CHANGE.OPT_IN]);
    await expect(view.contact(other, chand.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("counts the phone's contacts that arrived, removed ones aside (R7)", async () => {
    await prisma.contact.update({ where: { id: dana.id }, data: { removedFromPhoneAt: new Date() } });
    const { contactRepository } = await import("@server/audience/contact.repository");
    expect(await contactRepository.countFromPhone(shop)).toBe(1);
    await prisma.contact.update({ where: { id: dana.id }, data: { removedFromPhoneAt: null } });
  });
});
