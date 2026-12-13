-- demand-alerts Q21: each trigger, on or off, so "Alerts to buyers" can estimate an alert that is off (D4). Drops nothing.
CREATE TABLE "AlertTrigger" (
    "key" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "alert" TEXT NOT NULL,
    "reach" INTEGER NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AlertTrigger_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "AlertTrigger_orgId_at_idx" ON "AlertTrigger"("orgId", "at");

-- The card reads one shop's last 30 days of events (Q19); only `createdAt` was indexed.
CREATE INDEX "NotificationEvent_orgId_createdAt_idx" ON "NotificationEvent"("orgId", "createdAt");
