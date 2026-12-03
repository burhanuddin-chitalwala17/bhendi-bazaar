-- bulk-publish unit 2: a bulk run and its products (D3). New tables only; nothing is dropped.
CREATE TABLE "BulkRun" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "reviewedVersion" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BulkRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BulkRunItem" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "ticked" BOOLEAN NOT NULL DEFAULT true,
    "action" TEXT NOT NULL,
    "listingVersion" INTEGER,
    "fields" JSONB,
    "productSeenAt" TIMESTAMP(3) NOT NULL,
    "createMode" TEXT,
    "targetExternalId" TEXT,
    "pageTitle" TEXT,
    "pageChosen" BOOLEAN NOT NULL DEFAULT false,
    "outcome" TEXT NOT NULL DEFAULT 'waiting',
    "reason" TEXT,

    CONSTRAINT "BulkRunItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BulkRun_orgId_channel_createdAt_idx" ON "BulkRun"("orgId", "channel", "createdAt");
CREATE UNIQUE INDEX "BulkRunItem_runId_productId_key" ON "BulkRunItem"("runId", "productId");
CREATE INDEX "BulkRunItem_runId_outcome_idx" ON "BulkRunItem"("runId", "outcome");
CREATE INDEX "BulkRunItem_productId_idx" ON "BulkRunItem"("productId");

ALTER TABLE "BulkRun" ADD CONSTRAINT "BulkRun_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "ChannelConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BulkRunItem" ADD CONSTRAINT "BulkRunItem_runId_fkey" FOREIGN KEY ("runId") REFERENCES "BulkRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BulkRunItem" ADD CONSTRAINT "BulkRunItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BulkRun" ADD CONSTRAINT "BulkRun_values_check" CHECK ("state" IN ('suggesting', 'reviewing', 'sending', 'done', 'superseded'));
ALTER TABLE "BulkRunItem" ADD CONSTRAINT "BulkRunItem_values_check" CHECK (
    "action" IN ('create', 'update')
    AND "outcome" IN ('waiting', 'queued', 'skipped', 'refused')
    AND ("createMode" IS NULL OR "createMode" IN ('offer', 'new'))
);
