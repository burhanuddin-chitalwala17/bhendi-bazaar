/**
 * social-selling/consent-core unit 2 against a real schema: a buyer's YES, STOP and HINDI in a WhatsApp chat change
 * that shop's consent and get one confirming reply in their language; the shop's phone book arrives Not yet (D3, D4;
 * A1, A3, A4). Facts go through every registered sink in order, as the drain hands them; the platform is a fake.
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDisposableDb } from "../helpers/test-db";
import type { ConversationSource, OutgoingMessage } from "@server/channels/conversation-source.types";
import type { FactOf, SocialFact } from "@server/shared/social-events/facts";

const RUN = Date.now();
const SHOP_NAME = "Niqab Boutique";

describe.skipIf(!isDisposableDb)("consent keywords and contact sync (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let orgId = "";
  let otherOrgId = "";
  let code = "";
  let wa = "";
  let n = 0;

  const calls: OutgoingMessage[] = [];
  const fake: ConversationSource = {
    platform: "whatsapp",
    window: () => ({ state: "open", closesAt: null }),
    async send(message) {
      calls.push(message);
      return { platformMessageId: `wamid.out-${RUN}-${calls.length}` };
    },
    markRead: async () => undefined,
    typing: async () => undefined,
    fetchMedia: async () => ({ bytes: Buffer.alloc(0), mimeType: null }),
    actions: () => [],
  };

  const phone = () => `+9197${String(RUN).slice(-6)}${String(++n).padStart(2, "0")}`;

  function inbound(person: { phone: string; bsuid?: string }, text: string | null, extra: Partial<FactOf<"inbound-message">> = {}): FactOf<"inbound-message"> {
    const messageId = `wamid.in-${RUN}-${++n}`;
    return {
      kind: "inbound-message",
      key: messageId,
      connectionId: wa,
      platform: "whatsapp",
      occurredAt: new Date(),
      personKey: person.bsuid ?? person.phone,
      personScopedId: person.bsuid ?? null,
      personName: "Ayesha",
      personHandle: null,
      personPhone: person.phone,
      messageId,
      messageKind: "text",
      text,
      attachments: [],
      replyTo: null,
      buttonPayload: null,
      storyRef: null,
      productRetailerId: null,
      referral: null,
      unsupportedLabel: null,
      coordinates: null,
      ...extra,
    };
  }

  const sync = (action: "add" | "edit" | "remove", phoneE164: string, name: string | null): FactOf<"contact-change"> => ({
    kind: "contact-change",
    key: `sync-${RUN}-${++n}`,
    connectionId: wa,
    platform: "whatsapp",
    occurredAt: new Date(),
    action,
    phone: phoneE164,
    name,
  });

  /** As the drain does: every sink for the fact's kind, in order (the inbox stores it, then audience reads it). */
  async function deliver(...facts: SocialFact[]) {
    const { sinksFor } = await import("@server/shared/social-events/sinks");
    for (const fact of facts) for (const sink of sinksFor(fact.kind)) await sink.handle([fact] as never);
  }

  const contactOf = (phoneE164: string, org = orgId) => prisma.contact.findUnique({ where: { orgId_phoneE164: { orgId: org, phoneE164 } } });
  const stateOf = async (contactId: string) =>
    (await prisma.consent.findUnique({ where: { contactId_sender_channel: { contactId, sender: orgId, channel: "WHATSAPP" } } }))?.state ?? null;

  /** The automatic replies in the person's thread, opened. */
  async function replies(personKey: string): Promise<string[]> {
    const { seal } = await import("@server/shared/seal/seal");
    const rows = await prisma.message.findMany({
      where: { author: "AUTOMATIC", conversation: { orgId, threadKey: `dm:${personKey}` } },
      orderBy: { createdAt: "asc" },
      select: { id: true, bodySealed: true },
    });
    return Promise.all(rows.map((r) => seal.open({ orgId, table: "Message", rowId: r.id }, r.bodySealed!)));
  }

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    const { registerConversationSource, resetConversationSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    registerConversationSource(fake);
    code = `CKS-${RUN}`;
    const org = await prisma.org.create({ data: { code, handle: `cks${RUN}`, name: SHOP_NAME, email: `cks-${RUN}@example.invalid` }, select: { id: true } });
    orgId = org.id;
    const other = await prisma.org.create({ data: { code: `CKO-${RUN}`, handle: `cko${RUN}`, name: "Other shop", email: `cko-${RUN}@example.invalid` }, select: { id: true } });
    otherOrgId = other.id;
    wa = (await prisma.channelConnection.create({ data: { orgId, channel: "whatsapp", state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `WABA-CK-${RUN}`, externalPhoneId: `PN-CK-${RUN}` }, select: { id: true } })).id;
    await import("@server/inbox/inbox.sinks");
    await import("@server/audience/audience.sinks");
  });

  afterAll(async () => {
    const orgs = [orgId, otherOrgId];
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'orgId' = ANY($1::text[])`, orgs);
    await prisma.contact.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.orgDataKey.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.org.deleteMany({ where: { id: { in: orgs } } });
    const { resetConversationSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
  });

  beforeEach(() => {
    calls.length = 0;
  });

  it("the store button's link is wa.me to the connected number with YES and the shop's code, and sending it opts in from the store button (audience spec A2, Q10)", async () => {
    const { whatsappStoreNumber } = await import("@server/channels/whatsapp-store-number.service");
    expect(await whatsappStoreNumber.digitsFor(orgId)).toBeNull();
    const health = { displayNumber: "+91 98200 12345", displayName: SHOP_NAME, quality: null, tier: null, paymentSet: false };
    await prisma.channelConnection.update({ where: { id: wa }, data: { healthJson: health } });
    expect(await whatsappStoreNumber.digitsFor(orgId)).toBe("919820012345");
    expect(await whatsappStoreNumber.digitsFor(otherOrgId)).toBeNull();
    await prisma.channelConnection.update({ where: { id: wa }, data: { state: "NEEDS_RECONNECT" } });
    expect(await whatsappStoreNumber.digitsFor(orgId)).toBeNull();
    await prisma.channelConnection.update({ where: { id: wa }, data: { state: "CONNECTED" } });

    const button = await audience.storeButton(orgId);
    expect(button).toEqual({ digits: "919820012345", text: `YES ${code}` });
    const { text } = button!;
    const p = phone();
    const yes = inbound({ phone: p }, text);
    await deliver(yes);
    const contact = await contactOf(p);
    expect(contact).toMatchObject({ source: "STORE_BUTTON" });
    expect(await audience.may(orgId, contact!.id, "WHATSAPP")).toEqual({ yes: true });
    const [event] = await audience.history(orgId, contact!.id);
    expect(event).toMatchObject({ change: "OPT_IN", source: "STORE_BUTTON", evidence: { messageId: yes.messageId } });
  });

  it("YES from a number never seen makes a contact opted in, with the message as evidence, and confirms (spec A1, Q5)", async () => {
    const p = phone();
    const yes = inbound({ phone: p }, " Yes ");
    await deliver(yes);
    const contact = await contactOf(p);
    expect(contact).toMatchObject({ source: "CHAT", name: "Ayesha", nameSource: "PLATFORM" });
    expect(await audience.may(orgId, contact!.id, "WHATSAPP")).toEqual({ yes: true });
    const [event] = await audience.history(orgId, contact!.id);
    expect(event).toMatchObject({ change: "OPT_IN", source: "CHAT_KEYWORD", evidence: { messageId: yes.messageId } });
    expect(await replies(p)).toEqual([`You'll now get offers from ${SHOP_NAME}. Reply STOP any time to stop.`]);
  });

  it("STOP stops at once and confirms; a STOP in a sentence does nothing; a replayed YES does not undo the STOP (spec A1, Q9)", async () => {
    const p = phone();
    const yes = inbound({ phone: p }, `YES ${code}`);
    await deliver(yes);
    const contact = await contactOf(p);
    expect(await stateOf(contact!.id)).toBe("OPTED_IN");

    await deliver(inbound({ phone: p }, "don't stop sending the blue one"));
    expect(await stateOf(contact!.id)).toBe("OPTED_IN");

    await deliver(inbound({ phone: p }, "STOP"));
    expect(await audience.may(orgId, contact!.id, "WHATSAPP")).toEqual({ yes: false, reason: "STOPPED" });

    await deliver(yes);
    expect(await stateOf(contact!.id)).toBe("STOPPED");
    expect(await prisma.consentEvent.count({ where: { contactId: contact!.id } })).toBe(2);
    expect(await replies(p)).toEqual([
      `You'll now get offers from ${SHOP_NAME}. Reply STOP any time to stop.`,
      `You won't get offers from ${SHOP_NAME}. Reply START to get them again.`,
    ]);
  });

  it("HINDI switches the contact's language and the next confirmation comes in Hindi (spec A1, Q5)", async () => {
    const p = phone();
    await deliver(inbound({ phone: p }, "Haan"));
    await deliver(inbound({ phone: p }, "hindi"));
    expect((await contactOf(p))!.language).toBe("HI");
    await deliver(inbound({ phone: p }, "रोको"));
    expect(await replies(p)).toEqual([
      `You'll now get offers from ${SHOP_NAME}. Reply STOP any time to stop.`,
      `अब से ${SHOP_NAME} के संदेश हिंदी में आएँगे।`,
      `अब आपको ${SHOP_NAME} से ऑफ़र नहीं मिलेंगे। फिर से पाने के लिए START भेजें।`,
    ]);
  });

  it("the same person by number and then by WhatsApp id is one contact, which takes the id (hazard: two ids)", async () => {
    const p = phone();
    const bsuid = `IN.${RUN}.two-ids`;
    await deliver(sync("add", p, "Farah"));
    await deliver(inbound({ phone: p, bsuid }, "YES"));
    const contacts = await prisma.contact.findMany({ where: { orgId, phoneE164: p } });
    expect(contacts).toHaveLength(1);
    expect(contacts[0].bsuid).toBe(bsuid);
    expect(await stateOf(contacts[0].id)).toBe("OPTED_IN");
  });

  it("a STOP reaches both contacts when the shop holds the person by id in one and by number in another (hazard: two ids)", async () => {
    const p = phone();
    const bsuid = `IN.${RUN}.split`;
    const byId = await prisma.contact.create({ data: { orgId, bsuid, source: "CHAT" }, select: { id: true } });
    const byNumber = await prisma.contact.create({ data: { orgId, phoneE164: p, source: "ORDER" }, select: { id: true } });
    await audience.recordOptIn({ sender: orgId, contactId: byNumber.id, channel: "WHATSAPP", source: "CHECKOUT_BOX", evidence: { orderId: `${RUN}-split` } });

    await deliver(inbound({ phone: p, bsuid }, "STOP"));
    expect(await stateOf(byId.id)).toBe("STOPPED");
    expect(await stateOf(byNumber.id)).toBe("STOPPED");
    expect(await replies(bsuid)).toHaveLength(1);
  });

  it("a replayed older HINDI does not undo a later ENGLISH (Q18)", async () => {
    const p = phone();
    await deliver(inbound({ phone: p }, "YES"));
    const hindi = inbound({ phone: p }, "HINDI", { occurredAt: new Date(Date.now() - 60_000) });
    await deliver(hindi, inbound({ phone: p }, "ENGLISH"));
    expect((await contactOf(p))!.language).toBe("EN");
    await deliver(hindi);
    expect((await contactOf(p))!.language).toBe("EN");
  });

  it("a stranger writing the keyword in Hindi is answered in Hindi (Q18)", async () => {
    const p = phone();
    await deliver(inbound({ phone: p }, "बंद"));
    expect(await replies(p)).toEqual([`अब आपको ${SHOP_NAME} से ऑफ़र नहीं मिलेंगे। फिर से पाने के लिए START भेजें।`]);
  });

  it("a first offer's Yes button opts in its own contact with the button as evidence; another shop's contact is ignored (D5)", async () => {
    const { firstOfferPayload } = await import("@server/audience/first-offer");
    const p = phone();
    await deliver(sync("add", p, "Zara"));
    const contact = await contactOf(p);
    await deliver(inbound({ phone: p }, "Yes, keep me posted", { messageKind: "button", buttonPayload: firstOfferPayload("YES", contact!.id) }));
    const [event] = await audience.history(orgId, contact!.id);
    expect(event).toMatchObject({ change: "OPT_IN", source: "FIRST_OFFER", evidence: { button: "YES" } });

    const elsewhere = await prisma.contact.create({ data: { orgId: otherOrgId, phoneE164: p, source: "ORDER" }, select: { id: true } });
    await deliver(inbound({ phone: p }, "Stop messages", { messageKind: "button", buttonPayload: firstOfferPayload("STOP", elsewhere.id) }));
    expect(await prisma.consentEvent.count({ where: { contactId: elsewhere.id } })).toBe(0);
  });

  it("phone contacts arrive Not yet; a synced name fills only an empty one; matches keep their consent (spec A3, Q1, Q12)", async () => {
    const fresh = phone();
    const typed = phone();
    await prisma.contact.create({ data: { orgId, phoneE164: typed, name: "Typed name", nameSource: "TYPED", source: "UPLOAD" } });
    const known = phone();
    await deliver(inbound({ phone: known }, "YES"));

    await deliver(sync("add", fresh, "Phone book"), sync("add", typed, "Phone book"), sync("add", known, "Phone book"));
    const c = await contactOf(fresh);
    expect(c).toMatchObject({ source: "PHONE_SYNC", name: "Phone book", nameSource: "SYNCED" });
    expect(await audience.may(orgId, c!.id, "WHATSAPP")).toEqual({ yes: false, reason: "NOT_OPTED_IN" });
    expect((await contactOf(typed))!.name).toBe("Typed name");
    expect(await stateOf((await contactOf(known))!.id)).toBe("OPTED_IN");

    await deliver(sync("edit", fresh, "Renamed"));
    expect((await contactOf(fresh))!.name).toBe("Renamed");
  });

  it("a removal deletes only a contact with no consent history and no conversation; others stay, marked (Q1)", async () => {
    const bare = phone();
    const talked = phone();
    const consented = phone();
    await deliver(sync("add", bare, null), sync("add", talked, null), sync("add", consented, null));
    await deliver(inbound({ phone: talked }, "Is the kurta in M?"));
    await deliver(inbound({ phone: consented }, "STOP"));

    await deliver(sync("remove", bare, null), sync("remove", talked, null), sync("remove", consented, null));
    expect(await contactOf(bare)).toBeNull();
    expect((await contactOf(talked))!.removedFromPhoneAt).not.toBeNull();
    expect((await contactOf(consented))!.removedFromPhoneAt).not.toBeNull();

    await deliver(sync("add", talked, null));
    expect((await contactOf(talked))!.removedFromPhoneAt).toBeNull();
  });

  it("a removal keeps a contact already sent its first offer, so it is never offered twice (Q1, Q11)", async () => {
    const p = phone();
    await deliver(sync("add", p, null));
    const contact = await contactOf(p);
    expect(await audience.claimFirstOffer(orgId, contact!.id)).toBe(true);
    await deliver(sync("remove", p, null), sync("add", p, null));
    expect((await contactOf(p))!.firstOfferAt).not.toBeNull();
  });

  it("a person a deletion request forgot is not re-added by the phone book (spec A4, D6)", async () => {
    const p = phone();
    await deliver(inbound({ phone: p }, "YES"));
    await audience.forgetPerson({ phoneE164: p });
    await deliver(sync("add", p, "Back again"));
    expect(await contactOf(p)).toBeNull();
  });
});
