-- A chat's greeting row is kept once settled, so only one greeting is ever claimed per chat (enquiry-autoreplies Q17).
ALTER TABLE "AutoReplyPending" ADD COLUMN "settledAt" TIMESTAMP(3);
