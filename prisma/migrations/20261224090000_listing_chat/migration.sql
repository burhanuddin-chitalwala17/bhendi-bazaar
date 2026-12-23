-- listing-chat U1 (D1, D11): a product's conversation, its messages and its one undo record, and the measure's switch
-- counts. Additive; drops nothing. Deleting a Product deletes its chat, messages and undo (a chat carries no money, Q5);
-- `ProductMeasure` has no foreign key, so a removed draft keeps its switch counts.

-- CreateEnum
CREATE TYPE "ChatLanguage" AS ENUM ('EN', 'HI', 'GU', 'UR', 'HINGLISH');

-- CreateEnum
CREATE TYPE "ChatAuthorKind" AS ENUM ('SHOP', 'TEAM', 'CHAT');

-- CreateEnum
CREATE TYPE "ChatMessageKind" AS ENUM ('SHOP_TEXT', 'CHAT_SENTENCE', 'SAVED_SET', 'UNDONE_SET', 'SUGGESTION', 'PUT_ON_SALE');

-- CreateEnum
CREATE TYPE "ChatSetKind" AS ENUM ('ANSWERS', 'NUMBERS', 'COPY');

-- AlterTable
ALTER TABLE "ProductMeasure" ADD COLUMN "switchesToForm" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "switchesToChat" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "switchQuestions" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "ProductChat" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "language" "ChatLanguage" NOT NULL DEFAULT 'EN',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastMessageAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductChat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "authorKind" "ChatAuthorKind" NOT NULL,
    "authorId" TEXT,
    "kind" "ChatMessageKind" NOT NULL,
    "text" TEXT,
    "sentence" TEXT,
    "facts" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "setKind" "ChatSetKind",
    "setId" TEXT,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatUndo" (
    "chatId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "previous" JSONB NOT NULL,
    "stock" JSONB,
    "version" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatUndo_pkey" PRIMARY KEY ("chatId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductChat_productId_key" ON "ProductChat"("productId");

-- CreateIndex
CREATE INDEX "ProductChat_orgId_idx" ON "ProductChat"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "ChatMessage_setId_key" ON "ChatMessage"("setId");

-- CreateIndex
CREATE INDEX "ChatMessage_chatId_createdAt_idx" ON "ChatMessage"("chatId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "ProductChat" ADD CONSTRAINT "ProductChat_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "ProductChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatUndo" ADD CONSTRAINT "ChatUndo_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "ProductChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;
