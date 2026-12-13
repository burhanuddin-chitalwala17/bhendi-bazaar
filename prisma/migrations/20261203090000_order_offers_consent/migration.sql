-- audience unit 2 (D1, Q8): the checkout box's tick and wording version on the order. Adds only; discards nothing.
ALTER TABLE "Order" ADD COLUMN "offersConsent" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Order" ADD COLUMN "offersConsentVersion" TEXT;
