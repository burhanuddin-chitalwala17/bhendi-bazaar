-- order-updates unit 2: the shop's "Order updates on WhatsApp" switch (D2, R1), off until turned on. A new column only; nothing is dropped.
ALTER TABLE "MessagingSettings" ADD COLUMN "orderUpdatesOnWhatsApp" BOOLEAN NOT NULL DEFAULT false;
