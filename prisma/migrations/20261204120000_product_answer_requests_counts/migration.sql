-- product-answers D5, D6: back-in-stock requests (audience) and product enquiry counts (automations). Additive; nothing is dropped.
CREATE TABLE "BackInStockRequest" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "personKey" TEXT NOT NULL,
    "consentEvidence" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BackInStockRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AutoAnswer" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "kind" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutoAnswer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BackInStockRequest_orgId_productId_platform_personKey_key" ON "BackInStockRequest"("orgId", "productId", "platform", "personKey");
CREATE INDEX "BackInStockRequest_productId_idx" ON "BackInStockRequest"("productId");
CREATE INDEX "BackInStockRequest_platform_personKey_idx" ON "BackInStockRequest"("platform", "personKey");
CREATE UNIQUE INDEX "AutoAnswer_conversationId_messageId_kind_key" ON "AutoAnswer"("conversationId", "messageId", "kind");
CREATE INDEX "AutoAnswer_orgId_day_idx" ON "AutoAnswer"("orgId", "day");
