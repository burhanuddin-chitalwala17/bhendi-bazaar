-- social-selling/consent-core unit 2 (D3, D4; Q1, Q18): a contact removed on the shop's phone but kept is marked, and
-- a language switch remembers when it was asked, so a replayed older one cannot undo it. Two nullable columns; nothing dropped.
ALTER TABLE "Contact" ADD COLUMN "removedFromPhoneAt" TIMESTAMP(3);
ALTER TABLE "Contact" ADD COLUMN "languageSetAt" TIMESTAMP(3);
