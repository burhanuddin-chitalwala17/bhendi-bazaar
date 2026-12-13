-- Two reads that scanned (social-home Q10, order-updates Q11). Additive.
CREATE INDEX "WhatsAppSend_state_updatedAt_idx" ON "WhatsAppSend"("state", "updatedAt");

CREATE INDEX "Order_paymentStatus_paidAt_idx" ON "Order"("paymentStatus", "paidAt");
