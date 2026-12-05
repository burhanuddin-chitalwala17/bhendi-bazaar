-- audience Q38: when a ticked box was handed to audience, so a lost hand-over is swept.
ALTER TABLE "Order" ADD COLUMN "offersConsentHandedAt" TIMESTAMP(3);

-- Every paid ticked order so far counts as handed: replaying one could re-add a person forgotten since.
UPDATE "Order" SET "offersConsentHandedAt" = "paidAt" WHERE "offersConsent" AND "paymentStatus" = 'paid';
