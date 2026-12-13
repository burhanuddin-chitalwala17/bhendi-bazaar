-- social-selling/consent-core unit 3 (D6): the stop marker a deletion request leaves, and the time
-- index retention reads. A new table and an index only; nothing dropped.
-- CreateTable
CREATE TABLE "StopMarker" (
    "sender" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "phoneHash" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StopMarker_pkey" PRIMARY KEY ("sender","phoneHash","channel")
);

-- CreateIndex
CREATE INDEX "ConsentEvent_at_idx" ON "ConsentEvent"("at");

-- A stray channel would leave a marker no lookup finds.
ALTER TABLE "StopMarker" ADD CONSTRAINT "StopMarker_channel_check" CHECK ("channel" IN ('WHATSAPP', 'EMAIL'));
