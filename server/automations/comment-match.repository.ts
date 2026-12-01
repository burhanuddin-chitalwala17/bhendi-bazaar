import { randomUUID } from "node:crypto";
import { prisma } from "@server/shared/prisma";
import { COMMENT_MATCH_OUTCOME, type CommentMatchOutcome } from "./automations.types";

/** The one way to reach `CommentMatch` (ADR-0003). */

export interface MatchClaim {
  orgId: string;
  ruleId: string;
  commentId: string;
  personKey: string;
  postId: string | null;
  mediaId: string;
}

/**
 * What the claim found (D4): `send` — this run owns the comment's one DM (`resumed` when an earlier run
 * claimed it and stopped before the inbox queued it); `handled` — answered or settled already; `repeat` —
 * the person was sent this post's DM before, recorded now.
 */
export type ClaimResult = { kind: "send"; matchId: string; resumed: boolean } | { kind: "handled" } | { kind: "repeat" };

async function insert(claim: MatchClaim, outcome: CommentMatchOutcome): Promise<string | null> {
  const id = randomUUID();
  // No conflict target: the comment's own key and the one-per-person-per-post key both mean "not this one".
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    INSERT INTO "CommentMatch" ("id", "orgId", "ruleId", "commentId", "personKey", "postId", "mediaId", "outcome", "at")
    VALUES (${id}, ${claim.orgId}, ${claim.ruleId}, ${claim.commentId}, ${claim.personKey}, ${claim.postId}, ${claim.mediaId}, ${outcome}, timezone('UTC', now()))
    ON CONFLICT DO NOTHING
    RETURNING "id"`;
  return rows[0]?.id ?? null;
}

export const commentMatchRepository = {
  /** One DM per comment, ever, and one per person per post (R5, Q6): the row is the claim. */
  async claim(claim: MatchClaim): Promise<ClaimResult> {
    const matchId = await insert(claim, COMMENT_MATCH_OUTCOME.SENT);
    if (matchId) return { kind: "send", matchId, resumed: false };
    const existing = await prisma.commentMatch.findUnique({
      where: { commentId: claim.commentId },
      select: { id: true, orgId: true, outcome: true, messageId: true },
    });
    if (existing) {
      if (existing.orgId !== claim.orgId) return { kind: "handled" };
      const unfinished = existing.outcome === COMMENT_MATCH_OUTCOME.SENT && existing.messageId === null;
      return unfinished ? { kind: "send", matchId: existing.id, resumed: true } : { kind: "handled" };
    }
    // Not this comment's key, so the person's: a second comment of theirs on the post.
    await insert(claim, COMMENT_MATCH_OUTCOME.REPEAT);
    return { kind: "repeat" };
  },

  /** The inbox queued the DM: the claim keeps SENT and names the message. */
  async sent(orgId: string, matchId: string, messageId: string): Promise<void> {
    await prisma.commentMatch.updateMany({ where: { id: matchId, orgId, outcome: COMMENT_MATCH_OUTCOME.SENT }, data: { messageId } });
  },

  /** The work after the claim threw: the claim goes, so a retry starts clean. Only one the inbox never queued. */
  async release(orgId: string, matchId: string): Promise<void> {
    await prisma.commentMatch.deleteMany({ where: { id: matchId, orgId, outcome: COMMENT_MATCH_OUTCOME.SENT, messageId: null } });
  },

  /** No DM went: the claim settles, and gives up the person's place on the post. */
  async settle(orgId: string, matchId: string, outcome: Exclude<CommentMatchOutcome, "SENT" | "REPEAT">, reason: string | null): Promise<void> {
    await prisma.commentMatch.updateMany({
      where: { id: matchId, orgId, outcome: COMMENT_MATCH_OUTCOME.SENT, messageId: null },
      data: { outcome, reason },
    });
  },

  /** A rule's newest matches, on `(ruleId, at DESC)` (D5). */
  async recent(orgId: string, ruleId: string, take: number) {
    return await prisma.commentMatch.findMany({
      where: { orgId, ruleId },
      orderBy: [{ at: "desc" }, { id: "desc" }],
      take,
      select: { id: true, commentId: true, outcome: true, reason: true, messageId: true, at: true },
    });
  },

  /** DMs a rule sent in all, and since `since` (D5, Q11): SENT rows, pending ones too (Q16). */
  async sentCounts(orgId: string, ruleId: string, since: Date): Promise<{ total: number; since: number }> {
    const where = { orgId, ruleId, outcome: COMMENT_MATCH_OUTCOME.SENT };
    const [total, recent] = await Promise.all([prisma.commentMatch.count({ where }), prisma.commentMatch.count({ where: { ...where, at: { gte: since } } })]);
    return { total, since: recent };
  },

  /** A rule's SENT rows from `since`: the inbox ids of those queued, and how many are claimed but not queued yet. */
  async sentFrom(orgId: string, ruleId: string, since: Date): Promise<{ messageIds: string[]; unqueued: number }> {
    const rows = await prisma.commentMatch.findMany({
      where: { orgId, ruleId, outcome: COMMENT_MATCH_OUTCOME.SENT, at: { gte: since } },
      select: { messageId: true },
    });
    const messageIds = rows.flatMap((r) => (r.messageId ? [r.messageId] : []));
    return { messageIds, unqueued: rows.length - messageIds.length };
  },

  /** Meta asked us to forget the person (meta-foundation R7): their matches go, in every shop. */
  async forgetPerson(personKey: string): Promise<void> {
    await prisma.commentMatch.deleteMany({ where: { personKey } });
  },
};
