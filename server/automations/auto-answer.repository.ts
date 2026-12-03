import { fromIsoDay } from "@server/shared/india-time";
import { prisma } from "@server/shared/prisma";
import { AUTO_ANSWER_OUTCOME, type AutoAnswerKind, type AutoAnswerOutcome } from "./auto-replies.types";

/** The one repository of `AutoAnswer` (product-answers D6). */
export const autoAnswerRepository = {
  /** One enquiry and its outcome; a drain handing the message again keeps the first row. */
  async record(input: { orgId: string; day: string; kind: AutoAnswerKind; conversationId: string; messageId: string; outcome: AutoAnswerOutcome }): Promise<void> {
    await prisma.autoAnswer.createMany({ data: [{ ...input, day: fromIsoDay(input.day) }], skipDuplicates: true });
  },

  /** A which-one tapped: the chat's offers since `since` become answered. */
  async answerAsked(orgId: string, conversationId: string, kind: AutoAnswerKind, since: string): Promise<void> {
    await prisma.autoAnswer.updateMany({
      where: { orgId, conversationId, kind, outcome: AUTO_ANSWER_OUTCOME.ASKED_WHICH, day: { gte: fromIsoDay(since) } },
      data: { outcome: AUTO_ANSWER_OUTCOME.ANSWERED },
    });
  },

  async countsOn(orgId: string, kind: AutoAnswerKind, day: string): Promise<Map<string, number>> {
    const rows = await prisma.autoAnswer.groupBy({ by: ["outcome"], where: { orgId, kind, day: fromIsoDay(day) }, _count: { _all: true } });
    return new Map(rows.map((r) => [r.outcome, r._count._all]));
  },

  /** The chats behind a day's questions not answered automatically, most recent first (the strip's "need you"). */
  async notAnsweredOn(orgId: string, kind: AutoAnswerKind, day: string, take: number): Promise<string[]> {
    const rows = await prisma.autoAnswer.groupBy({
      by: ["conversationId"],
      where: { orgId, kind, day: fromIsoDay(day), outcome: { not: AUTO_ANSWER_OUTCOME.ANSWERED } },
      _max: { createdAt: true },
      orderBy: { _max: { createdAt: "desc" } },
      take,
    });
    return rows.map((r) => r.conversationId);
  },
};
