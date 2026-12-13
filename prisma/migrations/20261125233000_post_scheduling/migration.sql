-- social-selling/post-composer unit 2 (D3, D4, D9): who cancelled a post, when a destination was
-- claimed (A-D8), the destination states pinned, and the Failed tab's count by partial index.
-- Adds only; nothing dropped.
ALTER TABLE "Post" ADD COLUMN "cancelledById" TEXT;
ALTER TABLE "Post" ADD CONSTRAINT "Post_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PostDestination" ADD CONSTRAINT "PostDestination_state_known"
    CHECK ("state" IN ('DRAFT', 'WAITING', 'QUEUED', 'CLAIMED', 'PUBLISHED', 'READY', 'FAILED', 'CANCELLED'));

ALTER TABLE "PostDestination" ADD COLUMN "claimedAt" TIMESTAMP(3);

CREATE INDEX "PostDestination_failed_idx" ON "PostDestination"("postId") WHERE "state" = 'FAILED';
