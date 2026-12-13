-- social-selling/inbox-instagram unit 2: a comment's one private reply and hiding (D3, D4). Additive: three
-- nullable or defaulted columns. Nothing dropped.

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "privateReplyConversationId" TEXT,
ADD COLUMN     "privateReplySentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "hidden" BOOLEAN NOT NULL DEFAULT false;
