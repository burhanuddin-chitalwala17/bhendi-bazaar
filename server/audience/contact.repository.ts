import type { Prisma } from "@prisma/client";

import { prisma } from "@server/shared/prisma";
import { CONSENT_CHANNEL, isConsentState, type ConsentChannel, type ConsentState, type ContactReach, type Sender } from "./consent.types";

type Db = Prisma.TransactionClient | typeof prisma;

/** The one way to reach `Contact` (ADR-0003). Its consents are written by `consent.repository.ts`. */
export const contactRepository = {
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
      WHERE "id" = ${contactId} AND "orgId" = ${orgId} AND "firstOfferAt" IS NULL
        AND NOT EXISTS (SELECT 1 FROM "Consent" c WHERE c."contactId" = "Contact"."id" AND c."sender" = ${orgId} AND c."channel" = ${CONSENT_CHANNEL.WHATSAPP})`;
    return count === 1;
  },

  /** Every shop's contact for one person, by phone or business-scoped id (D6). */
  async findPerson(person: { phoneE164s: string[]; bsuids: string[] }, db: Db = prisma): Promise<{ id: string; orgId: string; phoneE164: string | null; bsuid: string | null }[]> {
    const or: Prisma.ContactWhereInput[] = [];
    if (person.phoneE164s.length > 0) or.push({ phoneE164: { in: person.phoneE164s } });
    if (person.bsuids.length > 0) or.push({ bsuid: { in: person.bsuids } });
    if (or.length === 0) return [];
    return db.contact.findMany({ where: { OR: or }, select: { id: true, orgId: true, phoneE164: true, bsuid: true } });
  },

  /** Its consents and events go with it (cascade): a deletion request leaves only stop markers (Q10). */
  async deleteMany(ids: string[], db: Db = prisma): Promise<number> {
    const { count } = await db.contact.deleteMany({ where: { id: { in: ids } } });
    return count;
  },
};
