-- social-selling/whatsapp-status-kit unit 1 (D4): a Status the shop marks as not posted is SKIPPED.
-- Widens the destination state CHECK only; nothing dropped.
ALTER TABLE "PostDestination" DROP CONSTRAINT "PostDestination_state_known";
ALTER TABLE "PostDestination" ADD CONSTRAINT "PostDestination_state_known"
    CHECK ("state" IN ('DRAFT', 'WAITING', 'QUEUED', 'CLAIMED', 'PUBLISHED', 'READY', 'SKIPPED', 'FAILED', 'CANCELLED'));
