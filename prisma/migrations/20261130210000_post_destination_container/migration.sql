-- social-selling instagram-publishing unit 2 (TRD D2; decisions Q2): a destination keeps the container
-- its plug made, so a retry within 24 hours reuses it and never publishes twice. Additive only; no DROP.
ALTER TABLE "PostDestination" ADD COLUMN "containerId" TEXT;
ALTER TABLE "PostDestination" ADD COLUMN "containerAt" TIMESTAMP(3);
