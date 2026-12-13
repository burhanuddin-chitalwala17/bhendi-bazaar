import type { Prisma } from "@prisma/client";

import { prisma } from "@server/shared/prisma";
import { AUDIENCE_CHIP, type AudienceChip } from "./audience-view.types";
import {
  CONSENT_CHANNEL,
  CONSENT_STATE,
  CONTACT_SOURCE,
  isConsentState,
  NAME_SOURCE,
  type ConsentChannel,
  type ConsentState,
  type ContactLanguage,
  type ContactReach,
  type ContactSource,
  type Sender,
} from "./consent.types";

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Who a first offer goes to (consent-core Q11, audience Q34): a phone or file contact never offered one, with no
 * WhatsApp answer to the shop, still on the phone, and reachable there.
 */
function firstOfferWhere(orgId: string): Prisma.ContactWhereInput {
  return {
    orgId,
    firstOfferAt: null,
    removedFromPhoneAt: null,
    source: { in: [CONTACT_SOURCE.PHONE_SYNC, CONTACT_SOURCE.UPLOAD] },
    OR: [{ phoneE164: { not: null } }, { bsuid: { not: null } }],
    consents: { none: { sender: orgId, channel: CONSENT_CHANNEL.WHATSAPP } },
  };
}

/** A shop's contacts under one chip and search (audience R1): its own consents only, as sender. */
export function audienceWhere(orgId: string, chip: AudienceChip, q?: string): Prisma.ContactWhereInput {
  const mine = { sender: orgId };
  const where: Prisma.ContactWhereInput[] = [{ orgId }];
  if (chip === AUDIENCE_CHIP.OPTED_IN) where.push({ consents: { some: { ...mine, state: CONSENT_STATE.OPTED_IN } } });
  if (chip === AUDIENCE_CHIP.STOPPED) {
    where.push({ consents: { some: { ...mine, state: CONSENT_STATE.STOPPED } } }, { consents: { none: { ...mine, state: CONSENT_STATE.OPTED_IN } } });
  }
  if (chip === AUDIENCE_CHIP.NOT_YET) where.push({ consents: { none: mine } });
  const term = q?.trim();
  if (term) where.push(/^\d{3,}$/.test(term) ? { phoneE164: { endsWith: term } } : { name: { contains: term, mode: "insensitive" } });
  return { AND: where };
}

const ROW = {
  id: true,
  name: true,
  phoneE164: true,
  source: true,
  removedFromPhoneAt: true,
} as const;

/** The shop's contacts these numbers and emails name, opted in on WhatsApp or email (demand-alerts D2). */
const reachedWhere = (orgId: string, keys: { phones: string[]; emails: string[] }): Prisma.ContactWhereInput => ({
  orgId,
  OR: [{ phoneE164: { in: keys.phones } }, { email: { in: keys.emails, mode: "insensitive" } }],
  consents: { some: { sender: orgId, channel: { in: [CONSENT_CHANNEL.WHATSAPP, CONSENT_CHANNEL.EMAIL] }, state: CONSENT_STATE.OPTED_IN } },
});

/** The one way to reach `Contact` (ADR-0003). Its consents are written by `consent.repository.ts`. */
export const contactRepository = {
  /** One page of the Audience list, newest first, with the shop's own consents per channel. */
  async audiencePage(orgId: string, chip: AudienceChip, q: string | undefined, skip: number, take: number) {
    const where = audienceWhere(orgId, chip, q);
    const [rows, total] = await prisma.$transaction([
      prisma.contact.findMany({
        where,
        select: { ...ROW, consents: { where: { sender: orgId }, select: { channel: true, state: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip,
        take,
      }),
      prisma.contact.count({ where }),
    ]);
    return { rows, total };
  },

  /** The shop's contact with its own consents per channel; null when not the shop's (R1). */
  async audienceRow(orgId: string, contactId: string) {
    return prisma.contact.findFirst({
      where: { id: contactId, orgId },
      select: { ...ROW, consents: { where: { sender: orgId }, select: { channel: true, state: true } } },
    });
  },

  /** How many of the shop's contacts it may message on one channel (audience R1). */
  async countOptedIn(orgId: string, channel: ConsentChannel): Promise<number> {
    return prisma.contact.count({ where: { orgId, consents: { some: { sender: orgId, channel, state: CONSENT_STATE.OPTED_IN } } } });
  },

  /** A list's members under its conditions (D4): how many, and who, for its count and for campaigns. */
  async countWhere(where: Prisma.ContactWhereInput): Promise<number> {
    return prisma.contact.count({ where });
  },

  async idsWhere(where: Prisma.ContactWhereInput, take?: number): Promise<string[]> {
    const rows = await prisma.contact.findMany({ where, select: { id: true }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take });
    return rows.map((r) => r.id);
  },

  async countFor(orgId: string): Promise<number> {
    return prisma.contact.count({ where: { orgId } });
  },

  /** The phone's contacts that arrived and are still on it (audience R7). */
  async countFromPhone(orgId: string): Promise<number> {
    return prisma.contact.count({ where: { orgId, source: CONTACT_SOURCE.PHONE_SYNC, removedFromPhoneAt: null } });
  },

  /** The shop's contact's full number, for Show only (audience Q19); null when not the shop's or none. */
  async phoneOf(orgId: string, contactId: string, db: Db = prisma): Promise<string | null> {
    const row = await db.contact.findFirst({ where: { id: contactId, orgId }, select: { phoneE164: true } });
    return row?.phoneE164 ?? null;
  },

  /**
   * The shop's contacts a person's number or email names, opted in to the shop on WhatsApp or email, a page at a
   * time by id (demand-alerts D2). Emails are matched case-blind, as a list's are.
   */
  async idsReachedPage(orgId: string, keys: { phones: string[]; emails: string[] }, afterId: string | null, take: number, db: Db = prisma): Promise<string[]> {
    if (keys.phones.length === 0 && keys.emails.length === 0) return [];
    const rows = await db.contact.findMany({
      where: { ...reachedWhere(orgId, keys), ...(afterId ? { id: { gt: afterId } } : {}) },
      select: { id: true },
      orderBy: { id: "asc" },
      take,
    });
    return rows.map((r) => r.id);
  },

  async countReached(orgId: string, keys: { phones: string[]; emails: string[] }, db: Db = prisma): Promise<number> {
    if (keys.phones.length === 0 && keys.emails.length === 0) return 0;
    return db.contact.count({ where: reachedWhere(orgId, keys) });
  },

  /** The number and email each of these contacts carries. */
  async reachOf(orgId: string, contactIds: string[], db: Db = prisma): Promise<Array<{ id: string; phoneE164: string | null; email: string | null }>> {
    if (contactIds.length === 0) return [];
    return db.contact.findMany({ where: { orgId, id: { in: contactIds } }, select: { id: true, phoneE164: true, email: true } });
  },

  /** `may`'s one indexed read: the contact's reach and its consent for (sender, channel) (D2). */
  async reachWithConsent(
    contactId: string,
    sender: Sender,
    channel: ConsentChannel,
    db: Db = prisma,
  ): Promise<{ contact: ContactReach; state: ConsentState | null } | null> {
    const row = await db.contact.findUnique({
      where: { id: contactId },
      select: {
        orgId: true,
        phoneE164: true,
        bsuid: true,
        email: true,
        consents: { where: { sender, channel }, select: { state: true } },
      },
    });
    if (!row) return null;
    const { consents, ...contact } = row;
    const state = consents[0]?.state;
    return { contact, state: state && isConsentState(state) ? state : null };
  },

  /** Where WhatsApp reaches the shop's contact: its number, else its WhatsApp id; null when not the shop's. */
  async whatsAppAddress(orgId: string, contactId: string, db: Db = prisma): Promise<{ phoneE164: string | null; bsuid: string | null } | null> {
    return db.contact.findFirst({ where: { id: contactId, orgId }, select: { phoneE164: true, bsuid: true } });
  },

  /** The names of the shop's own contacts among these ids; another shop's are absent. */
  async names(orgId: string, contactIds: string[]): Promise<Map<string, string | null>> {
    const rows = await prisma.contact.findMany({ where: { orgId, id: { in: contactIds } }, select: { id: true, name: true } });
    return new Map(rows.map((r) => [r.id, r.name]));
  },

  /** Where email reaches the shop's contact; null when it has none or is not the shop's. */
  async emailAddress(orgId: string, contactId: string, db: Db = prisma): Promise<string | null> {
    const row = await db.contact.findFirst({ where: { id: contactId, orgId }, select: { email: true } });
    return row?.email ?? null;
  },

  async orgOf(contactId: string, db: Db = prisma): Promise<string | null> {
    const row = await db.contact.findUnique({ where: { id: contactId }, select: { orgId: true } });
    return row?.orgId ?? null;
  },

  /**
   * The first offer's once-ever claim (D5, Q11): set only while unset, and only while the shop has no
   * WhatsApp answer from them, so a racing second claim and a STOP both find nothing to update.
   */
  async claimFirstOffer(orgId: string, contactId: string, at: Date, db: Db = prisma): Promise<boolean> {
    // One statement: Postgres re-checks "firstOfferAt" IS NULL on the locked row, so of racing claims one wins.
    const count = await db.$executeRaw`
      UPDATE "Contact" SET "firstOfferAt" = ${at}
      WHERE "id" = ${contactId} AND "orgId" = ${orgId} AND "firstOfferAt" IS NULL AND "removedFromPhoneAt" IS NULL
        AND ("phoneE164" IS NOT NULL OR "bsuid" IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM "Consent" c WHERE c."contactId" = "Contact"."id" AND c."sender" = ${orgId} AND c."channel" = ${CONSENT_CHANNEL.WHATSAPP})`;
    return count === 1;
  },

  /** Gives a claim back when its held send was skipped on release, so the contact is offered later (Q34). */
  async unclaimFirstOffer(orgId: string, contactId: string, db: Db = prisma): Promise<void> {
    await db.contact.updateMany({ where: { id: contactId, orgId, firstOfferAt: { not: null } }, data: { firstOfferAt: null } });
  },

  /** Whether a first offer's claim still stands for a release from the spending limit (Q33): taken, and no WhatsApp answer since. */
  async holdsFirstOffer(orgId: string, contactId: string, db: Db = prisma): Promise<boolean> {
    const count = await db.contact.count({
      where: { id: contactId, orgId, firstOfferAt: { not: null }, consents: { none: { sender: orgId, channel: CONSENT_CHANNEL.WHATSAPP } } },
    });
    return count === 1;
  },

  /** The shop's phone and file contacts a first offer may still go to, by id after `afterId` (D5, consent-core Q11). */
  async firstOfferCandidates(orgId: string, afterId: string | null, take: number, db: Db = prisma): Promise<{ id: string; name: string | null }[]> {
    return db.contact.findMany({
      where: { ...firstOfferWhere(orgId), ...(afterId ? { id: { gt: afterId } } : {}) },
      orderBy: { id: "asc" },
      take,
      select: { id: true, name: true },
    });
  },

  async countFirstOfferCandidates(orgId: string, db: Db = prisma): Promise<number> {
    return db.contact.count({ where: firstOfferWhere(orgId) });
  },

  /**
   * The contacts claimed since `from` (each claim commits with its send row, so these are the sends), and how many
   * of them are now opted in and stopped on WhatsApp (A6).
   */
  async firstOfferAnswers(orgId: string, from: Date, db: Db = prisma): Promise<{ claimed: number; yes: number; stop: number }> {
    const claimed = { orgId, firstOfferAt: { gte: from } };
    const answered = (state: ConsentState) => db.contact.count({ where: { ...claimed, consents: { some: { sender: orgId, channel: CONSENT_CHANNEL.WHATSAPP, state } } } });
    const [all, yes, stop] = await Promise.all([db.contact.count({ where: claimed }), answered(CONSENT_STATE.OPTED_IN), answered(CONSENT_STATE.STOPPED)]);
    return { claimed: all, yes, stop };
  },

  /** Every shop's contact for one person, by phone or business-scoped id (D6). */
  async findPerson(person: { phoneE164s: string[]; bsuids: string[] }, db: Db = prisma): Promise<{ id: string; orgId: string; phoneE164: string | null; bsuid: string | null }[]> {
    const or: Prisma.ContactWhereInput[] = [];
    if (person.phoneE164s.length > 0) or.push({ phoneE164: { in: person.phoneE164s } });
    if (person.bsuids.length > 0) or.push({ bsuid: { in: person.bsuids } });
    if (or.length === 0) return [];
    return db.contact.findMany({ where: { OR: or }, select: { id: true, orgId: true, phoneE164: true, bsuid: true } });
  },

  /**
   * The shop's contacts for the person writing (D3): one, which takes whichever key it lacked, or two when
   * an earlier chat kept only the id and an order or upload only the number (hazard: two ids). The
   * business-scoped id's comes first; a keyword changes both.
   */
  /** The shop's contact a chat is with, read only: the scoped id's first, else the number's; null when none. */
  async idForChat(orgId: string, person: { bsuid: string | null; phoneE164: string | null }, db: Db = prisma): Promise<string | null> {
    const or: Prisma.ContactWhereInput[] = [];
    if (person.bsuid) or.push({ bsuid: person.bsuid });
    if (person.phoneE164) or.push({ phoneE164: person.phoneE164 });
    if (or.length === 0) return null;
    const rows = await db.contact.findMany({ where: { orgId, OR: or }, select: { id: true, bsuid: true }, orderBy: { createdAt: "asc" } });
    return (rows.find((r) => person.bsuid && r.bsuid === person.bsuid) ?? rows[0])?.id ?? null;
  },

  async forChat(orgId: string, person: { bsuid: string | null; phoneE164: string | null }, db: Db = prisma): Promise<{ id: string; language: string }[]> {
    const or: Prisma.ContactWhereInput[] = [];
    if (person.bsuid) or.push({ bsuid: person.bsuid });
    if (person.phoneE164) or.push({ phoneE164: person.phoneE164 });
    if (or.length === 0) return [];
    const rows = await db.contact.findMany({ where: { orgId, OR: or }, select: { id: true, language: true, bsuid: true, phoneE164: true }, orderBy: { createdAt: "asc" } });
    rows.sort((a, b) => Number(b.bsuid === person.bsuid && !!person.bsuid) - Number(a.bsuid === person.bsuid && !!person.bsuid));
    if (rows.length === 1) {
      const [found] = rows;
      const fill: Prisma.ContactUpdateInput = {};
      if (!found.bsuid && person.bsuid) fill.bsuid = person.bsuid;
      if (!found.phoneE164 && person.phoneE164) fill.phoneE164 = person.phoneE164;
      if (Object.keys(fill).length > 0) await db.contact.update({ where: { id: found.id }, data: fill });
    }
    return rows.map((r) => ({ id: r.id, language: r.language }));
  },

  /** The shop's own contact's language, or null when the contact is not the shop's (R1). */
  async languageOf(orgId: string, contactId: string, db: Db = prisma): Promise<string | null> {
    const row = await db.contact.findFirst({ where: { id: contactId, orgId }, select: { language: true } });
    return row?.language ?? null;
  },

  /** A person never seen, writing a keyword (Q5, Q18): a contact from the chat, named as the platform names them. */
  async createFromChat(
    orgId: string,
    person: { bsuid: string | null; phoneE164: string | null; name: string | null; language: ContactLanguage; source?: ContactSource },
    db: Db = prisma,
  ): Promise<{ id: string; language: string }> {
    return db.contact.create({
      data: {
        orgId,
        bsuid: person.bsuid,
        phoneE164: person.phoneE164,
        name: person.name,
        nameSource: person.name ? NAME_SOURCE.PLATFORM : null,
        language: person.language,
        source: person.source ?? CONTACT_SOURCE.CHAT,
      },
      select: { id: true, language: true },
    });
  },

  /**
   * HINDI or ENGLISH (Q5): true when the language changed. Only a message newer than the last switch moves
   * it, so a drain handing an older one again cannot undo a later choice (Q18).
   */
  async setLanguage(orgId: string, contactId: string, language: ContactLanguage, at: Date, db: Db = prisma): Promise<boolean> {
    const newer = { OR: [{ languageSetAt: null }, { languageSetAt: { lt: at } }] };
    const { count } = await db.contact.updateMany({ where: { id: contactId, orgId, language: { not: language }, ...newer }, data: { language, languageSetAt: at } });
    if (count === 1) return true;
    await db.contact.updateMany({ where: { id: contactId, orgId, ...newer }, data: { languageSetAt: at } });
    return false;
  },

  /**
   * A phone-book add or edit (D4, Q1): made Not yet if new, back on the phone if it had been removed. A
   * synced name fills only an empty or earlier synced one, never one the shop typed or uploaded.
   */
  async syncFromPhone(orgId: string, phoneE164: string, name: string | null, db: Db = prisma): Promise<void> {
    const { id } = await db.contact.upsert({
      where: { orgId_phoneE164: { orgId, phoneE164 } },
      create: { orgId, phoneE164, name, nameSource: name ? NAME_SOURCE.SYNCED : null, source: CONTACT_SOURCE.PHONE_SYNC },
      update: { removedFromPhoneAt: null },
      select: { id: true },
    });
    if (!name) return;
    await db.contact.updateMany({
      where: { id, OR: [{ name: null }, { nameSource: NAME_SOURCE.SYNCED }] },
      data: { name, nameSource: NAME_SOURCE.SYNCED },
    });
  },

  /**
   * A file's row as the shop's contact (Q15): made Not yet if new (source UPLOAD); a known one keeps its
   * consent and its words, its empty name and email filled.
   */
  async fromUpload(orgId: string, row: { phone: string; name: string | null; email: string | null }, db: Db = prisma): Promise<string> {
    const { id } = await db.contact.upsert({
      where: { orgId_phoneE164: { orgId, phoneE164: row.phone } },
      create: { orgId, phoneE164: row.phone, name: row.name, nameSource: row.name ? NAME_SOURCE.TYPED : null, email: row.email, source: CONTACT_SOURCE.UPLOAD },
      update: {},
      select: { id: true },
    });
    if (row.name) await db.contact.updateMany({ where: { id, name: null }, data: { name: row.name, nameSource: NAME_SOURCE.TYPED } });
    if (row.email) await db.contact.updateMany({ where: { id, email: null }, data: { email: row.email } });
    return id;
  },

  /** How many of these numbers the shop holds as stopped on WhatsApp: an upload leaves them stopped (R5). */
  async countStoppedAmong(orgId: string, phonesE164: string[]): Promise<number> {
    if (phonesE164.length === 0) return 0;
    return prisma.contact.count({
      where: { orgId, phoneE164: { in: phonesE164 }, consents: { some: { sender: orgId, channel: CONSENT_CHANNEL.WHATSAPP, state: CONSENT_STATE.STOPPED } } },
    });
  },

  /**
   * The buyer of a paid order as this shop's contact (audience D1): found by phone, else by email, else made
   * (source ORDER). Their name and email fill only empty ones; the shop's own words are never overwritten.
   */
  async forOrder(orgId: string, buyer: { phoneE164: string | null; email: string | null; name: string | null }, db: Db = prisma): Promise<{ id: string }> {
    const fresh = { orgId, email: buyer.email, name: buyer.name, nameSource: buyer.name ? NAME_SOURCE.PLATFORM : null, source: CONTACT_SOURCE.ORDER };
    let contact: { id: string };
    if (buyer.phoneE164) {
      const { phoneE164 } = buyer;
      contact = await db.contact.upsert({ where: { orgId_phoneE164: { orgId, phoneE164 } }, create: { ...fresh, phoneE164 }, update: {}, select: { id: true } });
    } else if (buyer.email) {
      contact = (await db.contact.findFirst({ where: { orgId, email: buyer.email }, orderBy: { createdAt: "asc" }, select: { id: true } })) ?? (await db.contact.create({ data: fresh, select: { id: true } }));
    } else {
      throw new Error("An order's buyer has neither a phone nor an email");
    }
    if (buyer.email) await db.contact.updateMany({ where: { id: contact.id, email: null }, data: { email: buyer.email } });
    if (buyer.name) await db.contact.updateMany({ where: { id: contact.id, name: null }, data: { name: buyer.name, nameSource: NAME_SOURCE.PLATFORM } });
    return contact;
  },

  /** The shop's contact for a buyer's email, found and never made: the oldest, as `forOrder` picks it. */
  async byEmail(orgId: string, email: string, db: Db = prisma): Promise<{ id: string; name: string | null } | null> {
    return db.contact.findFirst({ where: { orgId, email: { equals: email, mode: "insensitive" } }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } });
  },

  async idByPhone(orgId: string, phoneE164: string, db: Db = prisma): Promise<{ id: string; bsuid: string | null } | null> {
    return db.contact.findUnique({ where: { orgId_phoneE164: { orgId, phoneE164 } }, select: { id: true, bsuid: true } });
  },

  /**
   * Removed on the phone (Q1): deleted only while nothing of it must last — no consent history, no first
   * offer (Q11: once ever) and no marketing send's record. Call under the consent lock.
   */
  async deleteIfUnused(id: string, db: Db = prisma): Promise<boolean> {
    const { count } = await db.contact.deleteMany({
      where: { id, firstOfferAt: null, consentEvents: { none: {} }, whatsAppSends: { none: {} }, marketingTouches: { none: {} } },
    });
    return count === 1;
  },

  async markRemovedFromPhone(id: string, at: Date, db: Db = prisma): Promise<void> {
    await db.contact.updateMany({ where: { id, removedFromPhoneAt: null }, data: { removedFromPhoneAt: at } });
  },

  /** Its consents and events go with it (cascade): a deletion request leaves only stop markers (Q10). */
  async deleteMany(ids: string[], db: Db = prisma): Promise<number> {
    const { count } = await db.contact.deleteMany({ where: { id: { in: ids } } });
    return count;
  },
};
