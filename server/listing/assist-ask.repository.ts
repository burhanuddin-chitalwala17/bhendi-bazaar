import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";

import type { PriorAsk } from "./assist-counts";
import type { AssistRefusal, SuggestionStatus } from "./assist.types";

/** One ask as stored (ai-listing-assist D12). */
export interface AssistAskRow {
  askId: string;
  orgId: string;
  subjectKey: string;
  attempt: number;
  countedAsNew: boolean;
  writingId: string | null;
  refusedFor: string | null;
  status: string | null;
  appliedFields: string[];
}

const SELECT = { askId: true, orgId: true, subjectKey: true, attempt: true, countedAsNew: true, writingId: true, refusedFor: true, status: true, appliedFields: true } as const;

export interface NewAsk {
  askId: string;
  orgId: string;
  subjectKey: string;
  attempt: number;
  countedAsNew: boolean;
  writingId: string;
}

/** The one reader and writer of `AssistAsk` (Invariant 5). Inside a transaction when it holds the shop's lock. */
export const assistAskRepository = {
  async byAskId(askId: string, tx: Prisma.TransactionClient = prisma): Promise<AssistAskRow | null> {
    return await tx.assistAsk.findUnique({ where: { askId }, select: SELECT });
  },

  /** A product's unrefused asks: what the attempt number and "counts as new" are worked out from. */
  async unrefusedOn(subjectKey: string, tx: Prisma.TransactionClient = prisma): Promise<PriorAsk[]> {
    return await tx.assistAsk.findMany({ where: { subjectKey, refusedFor: null }, select: { askedAt: true, countedAsNew: true } });
  },

  /** New products this shop has asked about inside a window: the rows that counted. */
  async countedBetween(orgId: string, window: { start: Date; end: Date }, tx: Prisma.TransactionClient = prisma): Promise<number> {
    return await tx.assistAsk.count({ where: { orgId, countedAsNew: true, askedAt: { gte: window.start, lt: window.end } } });
  },

  async insert(ask: NewAsk, tx: Prisma.TransactionClient): Promise<void> {
    await tx.assistAsk.create({ data: ask });
  },

  /** A refusal, recorded after its transaction rolled back (D9); a repeated ask id is already recorded, so it is left. */
  async insertRefused(ask: Omit<NewAsk, "writingId" | "countedAsNew">, refusedFor: AssistRefusal): Promise<void> {
    await prisma.assistAsk.createMany({ data: [{ ...ask, countedAsNew: false, refusedFor }], skipDuplicates: true });
  },

  /** How the call ended and what it filled; written once the call returns. */
  async settle(askId: string, status: SuggestionStatus, appliedFields: readonly string[]): Promise<void> {
    await prisma.assistAsk.update({ where: { askId }, data: { status, appliedFields: [...appliedFields] } });
  },

  /** A fallback call at the standard tier is the ask's answer, so a replay reads its reply and not the failed first row's. */
  async pointAt(askId: string, writingId: string): Promise<void> {
    await prisma.assistAsk.update({ where: { askId }, data: { writingId } });
  },

  /** The fields each of a product's asks filled, for the outcome at Put on sale (D17). */
  async appliedOn(subjectKey: string): Promise<Array<{ writingId: string | null; appliedFields: string[] }>> {
    return await prisma.assistAsk.findMany({ where: { subjectKey, refusedFor: null }, select: { writingId: true, appliedFields: true }, orderBy: { askedAt: "asc" } });
  },
};
