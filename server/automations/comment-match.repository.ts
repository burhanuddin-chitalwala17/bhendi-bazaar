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

  /** Meta asked us to forget the person (meta-foundation R7): their matches go, in every shop. */
  async forgetPerson(personKey: string): Promise<void> {
    await prisma.commentMatch.deleteMany({ where: { personKey } });
  },
};
