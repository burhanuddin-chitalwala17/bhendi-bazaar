import { inboxRead } from "@server/inbox/inbox-read.service";
import { fromIndiaMinute, indiaToday } from "@server/shared/india-time";
import { ACTIVITY_PAGE, type CommentActivityDTO, type CommentMatchOutcome } from "./automations.types";
import { commentMatchRepository } from "./comment-match.repository";
import { commentRuleRepository } from "./comment-rule.repository";
import { toRuleDto } from "./comment-rule.service";

/** How far back a DM may still be on its way: the private-reply window it was claimed in (Q6). */
const STILL_SENDING_DAYS = 7;
const DAY = 86_400_000;

/**
 * A post's Comment-to-DM section (D5, R9, Q11): its rule, DMs sent today (India's day) and in total, how many
 * are still being answered, and the newest matches. A DM's fate is the inbox message's, read there (Q16).
 */
export const commentActivityRead = {
  async forPost(orgId: string, postId: string, now: Date = new Date()): Promise<CommentActivityDTO | null> {
    const rule = await commentRuleRepository.forPost(orgId, postId);
    if (!rule) return null;
    const today = fromIndiaMinute(`${indiaToday(now)}T00:00`);
    const [counts, recent, pending] = await Promise.all([
      commentMatchRepository.sentCounts(orgId, rule.id, today),
      commentMatchRepository.recent(orgId, rule.id, ACTIVITY_PAGE),
      commentMatchRepository.sentFrom(orgId, rule.id, new Date(now.getTime() - STILL_SENDING_DAYS * DAY)),
    ]);
    const [answers, sending] = await Promise.all([
      inboxRead.commentAnswers(orgId, recent.map((m) => ({ commentId: m.commentId, messageId: m.messageId }))),
      inboxRead.stillSending(orgId, pending.messageIds),
    ]);
    return {
      rule: toRuleDto(rule),
      sentToday: counts.since,
      sentTotal: counts.total,
      answering: pending.unqueued + sending,
      matches: recent.map((m) => {
        const answer = answers.get(m.commentId);
        return {
          id: m.id,
          outcome: m.outcome as CommentMatchOutcome,
          reason: m.reason,
          at: m.at.toISOString(),
          personName: answer?.personName ?? null,
          personHandle: answer?.personHandle ?? null,
          comment: answer?.text ?? null,
          conversationId: answer?.conversationId ?? null,
          dmState: answer?.dmState ?? null,
        };
      }),
    };
  },
};
