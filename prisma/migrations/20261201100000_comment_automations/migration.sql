-- social-selling/comment-automations unit 1: comment rules and the comments they answered (D1). Additive:
-- two new tables and an index on PostDestination. Nothing dropped.
-- CreateTable
CREATE TABLE "CommentRule" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "postId" TEXT,
    "keyword" TEXT NOT NULL,
    "messageTemplate" TEXT NOT NULL,
    "productIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "publicReply" BOOLEAN NOT NULL DEFAULT false,
    "publicReplyText" TEXT,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommentRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommentMatch" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "personKey" TEXT NOT NULL,
    "postId" TEXT,
    "mediaId" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "reason" TEXT,
    "messageId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommentMatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommentRule_orgId_postId_idx" ON "CommentRule"("orgId", "postId");

-- CreateIndex
CREATE UNIQUE INDEX "CommentMatch_commentId_key" ON "CommentMatch"("commentId");

-- CreateIndex
CREATE INDEX "CommentMatch_ruleId_at_idx" ON "CommentMatch"("ruleId", "at" DESC);

-- AddForeignKey
ALTER TABLE "CommentRule" ADD CONSTRAINT "CommentRule_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentMatch" ADD CONSTRAINT "CommentMatch_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "CommentRule"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- One rule per post, and one shop-wide rule (postId null) per shop (D1, Q1).
CREATE UNIQUE INDEX "CommentRule_post_key" ON "CommentRule"("orgId", "postId") WHERE "postId" IS NOT NULL;
CREATE UNIQUE INDEX "CommentRule_shop_wide_key" ON "CommentRule"("orgId") WHERE "postId" IS NULL;

-- At most one DM per person per post, whichever rule sent it (R5, Q6): only a SENT row holds the place.
CREATE UNIQUE INDEX "CommentMatch_one_per_person_key" ON "CommentMatch"("orgId", "mediaId", "personKey") WHERE "outcome" = 'SENT';

-- A comment finds its post by the platform's id (D4).
CREATE INDEX "PostDestination_platformId_idx" ON "PostDestination"("platformId");

ALTER TABLE "CommentMatch" ADD CONSTRAINT "CommentMatch_outcome_check"
  CHECK ("outcome" IN ('SENT', 'FAILED', 'TOO_LATE', 'REPEAT', 'NOTHING_TO_SEND'));
ALTER TABLE "CommentRule" ADD CONSTRAINT "CommentRule_keyword_check" CHECK (char_length("keyword") BETWEEN 2 AND 20);
ALTER TABLE "CommentRule" ADD CONSTRAINT "CommentRule_message_check" CHECK (char_length("messageTemplate") <= 1000);
ALTER TABLE "CommentRule" ADD CONSTRAINT "CommentRule_public_reply_check" CHECK (char_length("publicReplyText") <= 300);
