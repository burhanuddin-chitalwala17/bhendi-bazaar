-- social-selling/post-composer unit 3 (D5, D6, D8): a waiting destination offered once its platform connects,
-- the price hold's "Publish as is", and the two held states. Adds only; nothing dropped.
ALTER TABLE "Post" ADD COLUMN "priceAcceptedVersion" INTEGER;
ALTER TABLE "PostDestination" ADD COLUMN "offeredAt" TIMESTAMP(3);

ALTER TABLE "PostDestination" DROP CONSTRAINT "PostDestination_state_known";
ALTER TABLE "PostDestination" ADD CONSTRAINT "PostDestination_state_known"
    CHECK ("state" IN ('DRAFT', 'WAITING', 'QUEUED', 'CLAIMED', 'PUBLISHED', 'READY', 'SKIPPED', 'FAILED', 'CANCELLED', 'HELD_PRICE', 'LATE'));

-- The Saved tab's, the card's and Home's waiting counts (D5), and the bell's still-held check.
CREATE INDEX "PostDestination_waiting_idx" ON "PostDestination"("postId") WHERE "state" IN ('WAITING', 'HELD_PRICE', 'LATE');
