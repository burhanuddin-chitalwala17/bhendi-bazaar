import type { Prisma } from "@prisma/client";

import { prisma } from "@server/shared/prisma";
import type { ConsentChannel, Sender } from "./consent.types";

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

  async markedAmong(sender: Sender, phoneHashes: string[]): Promise<Set<string>> {
    if (phoneHashes.length === 0) return new Set();
    const rows = await prisma.stopMarker.findMany({ where: { sender, phoneHash: { in: phoneHashes } }, select: { phoneHash: true }, distinct: ["phoneHash"] });
    return new Set(rows.map((r) => r.phoneHash));
  },
};
