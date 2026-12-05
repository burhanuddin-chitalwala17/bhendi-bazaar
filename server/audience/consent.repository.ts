import type { Prisma } from "@prisma/client";

import { prisma } from "@server/shared/prisma";
import {
  CONSENT_CHANGE,
  CONSENT_STATE,
  isConsentState,
  PLATFORM_SENDER,
  type ConsentChange,
  type ConsentChannel,
  type ConsentHistoryEntryDTO,
  type ConsentSource,
  type ConsentState,
  type Sender,
} from "./consent.types";

/**
 * The one way to reach `ConsentEvent` and `Consent`: one aggregate, since the projection is written
 * only in the transaction that appends its event (consent-core D1).
 */
export const consentRepository = {
  /** Serialises changes to one (contact, sender, channel), so an upload cannot slip past a STOP. */
  async lock(tx: Prisma.TransactionClient, contactId: string, sender: Sender, channel: ConsentChannel): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`consent:${contactId}:${sender}:${channel}`}))`;
  },

  async stateOf(tx: Prisma.TransactionClient, contactId: string, sender: Sender, channel: ConsentChannel): Promise<ConsentState | null> {
    const row = await tx.consent.findUnique({
      where: { contactId_sender_channel: { contactId, sender, channel } },
      select: { state: true },
    });
    return row && isConsentState(row.state) ? row.state : null;
  },

  /** The stored state and when it began, or null for Not yet. */
  async standing(contactId: string, sender: Sender, channel: ConsentChannel): Promise<{ state: ConsentState; since: Date } | null> {
    const row = await prisma.consent.findUnique({
      where: { contactId_sender_channel: { contactId, sender, channel } },
      select: { state: true, since: true },
    });
    return row && isConsentState(row.state) ? { state: row.state, since: row.since } : null;
  },

  /** Whether this chat message already changed this shop's consent: a drain may hand it again (D3). Call under `lock`. */
  async recordedFromMessage(tx: Prisma.TransactionClient, contactId: string, orgId: string, messageId: string): Promise<boolean> {
    const rows = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM "ConsentEvent"
      WHERE "contactId" = ${contactId} AND "orgId" = ${orgId}
        AND "evidence"->>'messageId' = ${messageId}
      LIMIT 1`;
    return rows.length > 0;
  },

    /** Whether a STOP was recorded at or after `since`: it outranks an older opt-in arriving late (audience D1). Call under `lock`. */
  async stoppedSince(tx: Prisma.TransactionClient, contactId: string, sender: Sender, channel: ConsentChannel, since: Date): Promise<boolean> {
    const orgId = sender === PLATFORM_SENDER ? null : sender;
    const rows = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM "ConsentEvent"
      WHERE "contactId" = ${contactId} AND "orgId" IS NOT DISTINCT FROM ${orgId} AND "channel" = ${channel}
        AND "change" = ${CONSENT_CHANGE.STOP} AND "at" >= ${since}
      LIMIT 1`;
    return rows.length > 0;
  },

    /** Appends the event and moves the projection to `state`; call under `lock`. */
  async append(
    tx: Prisma.TransactionClient,
    change: {
      contactId: string;
      sender: Sender;
      channel: ConsentChannel;
      change: ConsentChange;
      state: ConsentState;
      source: ConsentSource;
      evidence: Prisma.InputJsonObject;
      at: Date;
    },
  ): Promise<void> {
    const event = await tx.consentEvent.create({
      data: {
        orgId: change.sender === PLATFORM_SENDER ? null : change.sender,
        contactId: change.contactId,
        channel: change.channel,
        change: change.change,
        source: change.source,
        evidence: change.evidence,
        at: change.at,
      },
      select: { id: true },
    });
    const projection = { state: change.state, since: change.at, sourceEventId: event.id };
    await tx.consent.upsert({
      where: { contactId_sender_channel: { contactId: change.contactId, sender: change.sender, channel: change.channel } },
      create: { contactId: change.contactId, sender: change.sender, channel: change.channel, ...projection },
      update: projection,
    });
  },

  /** A shop's own history with a contact, newest first; the platform's never shows to a shop (parent Q27). */
  async historyFor(orgId: string, contactId: string, limit?: number): Promise<ConsentHistoryEntryDTO[]> {
    const rows = await prisma.consentEvent.findMany({
      where: { contactId, orgId },
      orderBy: [{ at: "desc" }, { id: "desc" }],
      take: limit,
      select: { channel: true, change: true, source: true, evidence: true, at: true },
    });
    // The migration's CHECK constraints hold `channel` and `change` to their closed sets.
    return rows as ConsentHistoryEntryDTO[];
  },

  /** Every sender holding a consent on these contacts, platform included. */
  async sendersFor(tx: Prisma.TransactionClient, contactIds: string[]): Promise<Sender[]> {
    const rows = await tx.consent.findMany({ where: { contactId: { in: contactIds } }, select: { sender: true }, distinct: ["sender"] });
    return rows.map((r) => r.sender);
  },

  /**
   * One batch of retention (D6, Q10): events of contacts whose last change is before `cutoff`, except
   * the event a STOP stands on, so a stop outlives its history and no upload revives it (R5, Q16).
   */
  async deleteExpired(cutoff: Date, batch: number): Promise<number> {
    return prisma.$executeRaw`
      DELETE FROM "ConsentEvent" WHERE "id" IN (
        SELECT e."id" FROM "ConsentEvent" e
        WHERE e."at" < ${cutoff}
          AND NOT EXISTS (SELECT 1 FROM "ConsentEvent" n WHERE n."contactId" = e."contactId" AND n."at" >= ${cutoff})
          AND NOT EXISTS (SELECT 1 FROM "Consent" c WHERE c."sourceEventId" = e."id" AND c."state" = ${CONSENT_STATE.STOPPED})
        LIMIT ${batch}
      )`;
  },
};
