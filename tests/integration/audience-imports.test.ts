/**
 * social-selling/audience unit 4 against a real schema: a file of contacts read, counted and added as Not yet,
 * never reviving a STOP or a forgotten person, and named by a list's "From file" (R4, A3, D3, Q15, Q30).
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { isDisposableDb } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("audience imports (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let imports: typeof import("@server/audience/contact-import.service").contactImportService;
  let lists: typeof import("@server/audience/contact-list.service").contactListService;

  const stamp = `ai${Date.now().toString(36)}`;
  const prefix = `9${String(Math.floor(Math.random() * 90) + 10)}`;
  const mobile = (i: number) => `${prefix}${String(i).padStart(7, "0")}`;
  const e164 = (i: number) => `+91${mobile(i)}`;
  let shop: string;
  let other: string;
  let racing = "";

  // 196 valid numbers and 4 that are not (A3).
  const rows: { cells: Record<string, string> }[] = [
    ...Array.from({ length: 196 }, (_, i) => ({ cells: { "mobile number": mobile(i), "full name": `${stamp} ${i}`, email: i === 0 ? "A@Example.com" : "" } })),
    { cells: { "mobile number": "12345", "full name": "Short" } },
    { cells: { "mobile number": "not a phone", "full name": "Words" } },
    { cells: { "mobile number": "0000000000", "full name": "Zeros" } },
    { cells: { "full name": "No number" } },
  ];
  const sheet = { headers: ["full name", "mobile number", "email"], rows };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    ({ contactImportService: imports } = await import("@server/audience/contact-import.service"));
    ({ contactListService: lists } = await import("@server/audience/contact-list.service"));
    const org = (code: string) => prisma.org.create({ data: { code: code.toUpperCase(), handle: code, name: "Import Shop", email: `${code}@example.invalid` }, select: { id: true } });
    shop = (await org(stamp)).id;
    other = (await org(`${stamp}o`)).id;

    // Number 1 stopped this shop earlier; number 2 asked to be forgotten.
    const stopped = await prisma.contact.create({ data: { orgId: shop, phoneE164: e164(1), name: "Typed by the shop", source: "CHAT" }, select: { id: true } });
    await audience.recordStop({ sender: shop, contactId: stopped.id, channel: "WHATSAPP", source: "CHAT_KEYWORD", evidence: { messageId: `${stamp}-stop` } });
    await prisma.contact.create({ data: { orgId: shop, phoneE164: e164(2), source: "CHAT" } });
    await audience.forgetPerson({ phoneE164: e164(2) });
  });

  afterAll(async () => {
    await prisma.org.deleteMany({ where: { id: { in: [shop, other, racing] } } });
    await prisma.stopMarker.deleteMany({ where: { sender: { in: [shop, racing] } } });
  });

  it("previews 200 rows as 196 valid and 4 skipped, with the stopped named and five masked rows (spec A3)", async () => {
    const preview = await imports.preview(shop, sheet, null);
    expect(preview.columns).toEqual({ phone: "mobile number", name: "full name", email: "email" });
    expect(preview).toMatchObject({ total: 200, valid: 196, skipped: 4, stopped: 2 });
    expect(preview.samples).toHaveLength(5);
    expect(preview.samples[0]).toEqual({ name: `${stamp} 0`, last4: mobile(0).slice(-4) });
    expect(JSON.stringify(preview)).not.toContain(mobile(0));
  });

  it("refuses a file with no phone column, and one over 5,000 rows (ux.md: Refused, Over 5,000 rows)", async () => {
    const noPhone = { headers: ["full name"], rows: [{ cells: { "full name": "A" } }] };
    expect((await imports.preview(shop, noPhone, null)).columns).toBeNull();
    await expect(imports.start(shop, "x.csv", noPhone, null)).rejects.toThrow("couldn't find phone numbers");
    const big = { headers: ["phone"], rows: Array.from({ length: 5_001 }, () => ({ cells: { phone: mobile(3) } })) };
    await expect(imports.start(shop, "big.csv", big, null)).rejects.toThrow("5,000");
  });

  it("adds 196 as Not yet from the file; the stopped stay stopped and the forgotten stay out (spec A3, R5, D3)", async () => {
    const { id, valid } = await imports.start(shop, "Diwali.csv", sheet, null);
    expect(valid).toBe(196);
    expect(await prisma.contact.count({ where: { orgId: shop } })).toBe(1);
    await imports.run(shop, id);

    const added = await prisma.contact.findMany({ where: { orgId: shop }, select: { phoneE164: true, source: true, name: true, email: true, consents: { select: { state: true } } } });
    expect(added).toHaveLength(195);
    expect(added.filter((c) => c.source === "UPLOAD")).toHaveLength(194);
    expect(added.some((c) => c.phoneE164 === e164(2))).toBe(false);
    const first = added.find((c) => c.phoneE164 === e164(0))!;
    expect(first).toMatchObject({ name: `${stamp} 0`, email: "a@example.com", consents: [] });
    const stopped = added.find((c) => c.phoneE164 === e164(1))!;
    expect(stopped).toMatchObject({ name: "Typed by the shop", consents: [{ state: "STOPPED" }] });

    const file = await prisma.contactImport.findUnique({ where: { id } });
    expect(file).toMatchObject({ state: "DONE", total: 200, valid: 196, skipped: 4, added: 195, rows: [] });
    // A replay of the finished job adds nothing.
    await imports.run(shop, id);
    expect(await prisma.contact.count({ where: { orgId: shop } })).toBe(195);
    expect(await imports.forOrg(shop)).toEqual([{ id, filename: "Diwali.csv", valid: 196 }]);
    expect(await imports.forOrg(other)).toEqual([]);
  });

  it("'From file: Diwali.csv' counts the file's people opted in on WhatsApp, and another shop's file names no one (spec A4, Q30)", async () => {
    const [{ id }] = await imports.forOrg(shop);
    const none = { categoryIds: [] as string[], wishlisted: false, orderedWithinDays: null, importId: null };
    expect(await lists.countFilter(shop, { ...none, importId: id })).toBe(0);
    const yes = await prisma.contact.findFirst({ where: { orgId: shop, phoneE164: e164(5) }, select: { id: true } });
    await audience.recordOptIn({ sender: shop, contactId: yes!.id, channel: "WHATSAPP", source: "CHAT_KEYWORD", evidence: { messageId: `${stamp}-yes` } });
    const outside = await prisma.contact.create({ data: { orgId: shop, phoneE164: "+919000000001", source: "CHAT" }, select: { id: true } });
    await audience.recordOptIn({ sender: shop, contactId: outside.id, channel: "WHATSAPP", source: "CHAT_KEYWORD", evidence: { messageId: `${stamp}-out` } });
    expect(await lists.countFilter(shop, { ...none, importId: id })).toBe(1);
    expect(await lists.countFilter(other, { ...none, importId: id })).toBe(0);
  });

  it("Q39: a deletion request landing between a page's marker read and its upsert does not leave the person re-added", async () => {
    racing = (await prisma.org.create({ data: { code: `${stamp}R`.toUpperCase(), handle: `${stamp}r`, name: "Race Shop", email: `${stamp}r@example.invalid` }, select: { id: true } })).id;
    await prisma.contact.create({ data: { orgId: racing, phoneE164: e164(900), source: "CHAT" } });
    const file = { headers: ["phone"], rows: [{ cells: { phone: mobile(900) } }] };
    const { id } = await imports.start(racing, "race.csv", file, null);

    // The deletion request starts the moment the page has read the markers; the page goes on only once the
    // request has finished or is waiting on a lock, so without the lock it always lands first.
    const read = audience.forgottenAmong.bind(audience);
    let forget: Promise<unknown> | null = null;
    const blocked = async () =>
      (await prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted`)[0].n > BigInt(0);
    const spy = vi.spyOn(audience, "forgottenAmong").mockImplementation(async (...args) => {
      const marked = await read(...args);
      let done = false;
      forget = audience.forgetPerson({ phoneE164: e164(900) }).finally(() => { done = true; });
      while (!done && !(await blocked())) await new Promise((r) => setTimeout(r, 10));
      return marked;
    });
    try {
      await imports.run(racing, id);
    } finally {
      spy.mockRestore();
    }
    await forget;
    expect(await prisma.contact.count({ where: { orgId: racing, phoneE164: e164(900) } })).toBe(0);
    expect(await audience.forgottenAmong(racing, [e164(900)])).toEqual(new Set([e164(900)]));
  });
});
