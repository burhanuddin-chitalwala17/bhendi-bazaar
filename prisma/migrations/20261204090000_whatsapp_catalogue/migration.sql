-- whatsapp-catalogue unit 2: the catalogue a WhatsApp number keeps, its items and its batches (D2, D4, D6, Q16). New tables only; nothing is dropped.
-- CreateTable
CREATE TABLE "WhatsAppCatalogue" (
    "connectionId" TEXT NOT NULL,
    "catalogueId" TEXT NOT NULL,
    "phoneId" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppCatalogue_pkey" PRIMARY KEY ("connectionId")
);

-- CreateTable
CREATE TABLE "CatalogueItem" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "retailerId" TEXT NOT NULL,
    "contentHash" TEXT,
    "state" TEXT NOT NULL,
    "op" TEXT,
    "batchId" TEXT,
    "reasonCode" TEXT,
    "metaReason" TEXT,
    "lastSentAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogueItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogueBatch" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "itemCount" INTEGER NOT NULL,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "metaHandle" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "CatalogueBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CatalogueItem_batchId_idx" ON "CatalogueItem"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogueItem_connectionId_productId_key" ON "CatalogueItem"("connectionId", "productId");

-- CreateIndex
CREATE INDEX "CatalogueBatch_connectionId_state_idx" ON "CatalogueBatch"("connectionId", "state");

-- AddForeignKey
ALTER TABLE "WhatsAppCatalogue" ADD CONSTRAINT "WhatsAppCatalogue_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "ChannelConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogueItem" ADD CONSTRAINT "CatalogueItem_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "ChannelConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogueBatch" ADD CONSTRAINT "CatalogueBatch_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "ChannelConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- The card's counts by state (D7).
CREATE INDEX "CatalogueItem_sent_idx" ON "CatalogueItem"("connectionId") WHERE "state" = 'SENT';
CREATE INDEX "CatalogueItem_left_out_idx" ON "CatalogueItem"("connectionId", "reasonCode") WHERE "state" = 'LEFT_OUT';
CREATE INDEX "CatalogueItem_refused_idx" ON "CatalogueItem"("connectionId") WHERE "state" = 'REFUSED';
