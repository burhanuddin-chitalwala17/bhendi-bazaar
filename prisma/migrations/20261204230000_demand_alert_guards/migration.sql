-- demand-alerts unit 2: per-alert switches on MessagingSettings and the price-drop guard (D3, D4). Drops nothing.
ALTER TABLE "MessagingSettings" ADD COLUMN "alerts" JSONB NOT NULL DEFAULT '{}';

CREATE TABLE "AlertGuard" (
    "kind" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AlertGuard_pkey" PRIMARY KEY ("kind","productId","contactId","day")
);
