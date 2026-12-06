-- When Instagram's echo of our own send was attached to its row (inbox-instagram Q15). Nullable: no backfill.
ALTER TABLE "Message" ADD COLUMN "echoedAt" TIMESTAMP(3);
