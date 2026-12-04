import type { Prisma } from "@prisma/client";

import { prisma } from "@server/shared/prisma";
import type { ConsentChannel, Sender } from "./consent.types";

/** Past an upload page's own 120 s: a transaction waiting on the deletion lock may wait out one whole page (Q39). */
export const FORGET_LOCK_TIMEOUT_MS = 150_000;

/** The one way to reach `StopMarker` (consent-core D6). Markers are only ever added. */
export const stopMarkerRepository = {
  /** Answers how many were new; one already there keeps its first date. */
  async leave(tx: Prisma.TransactionClient, markers: { sender: Sender; channel: ConsentChannel; phoneHash: string }[], at: Date): Promise<number> {
    if (markers.length === 0) return 0;
    const { count } = await tx.stopMarker.createMany({ data: markers.map((m) => ({ ...m, at })), skipDuplicates: true });
    return count;
  },

  /** Whether a deletion request left this person a marker, for any sender, at or after `since` (audience Q38). */
  async leftSince(tx: Prisma.TransactionClient, phoneHash: string, since: Date): Promise<boolean> {
    return (await tx.stopMarker.count({ where: { phoneHash, at: { gte: since } } })) > 0;
  },

  /**
   * A deletion request holds this exclusively; anything that reads the markers and then adds a contact holds it
   * shared, so a request never lands between that read and the write (audience Q39). Take it first in the transaction.
   */
  async holdAgainstForget(tx: Prisma.TransactionClient, mode: "shared" | "exclusive"): Promise<void> {
    // The two-key form: its own key space, apart from the one-key `hashtext` locks elsewhere.
    if (mode === "exclusive") await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('audience'), hashtext('forget'))`;
    else await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext('audience'), hashtext('forget'))`;
  },

  async markedAmong(sender: Sender, phoneHashes: string[], db: Pick<Prisma.TransactionClient, "stopMarker"> = prisma): Promise<Set<string>> {
    if (phoneHashes.length === 0) return new Set();
    const rows = await db.stopMarker.findMany({ where: { sender, phoneHash: { in: phoneHashes } }, select: { phoneHash: true }, distinct: ["phoneHash"] });
    return new Set(rows.map((r) => r.phoneHash));
  },
};
