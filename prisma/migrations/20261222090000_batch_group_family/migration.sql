-- bulk-photo-drop U3 (D5): the family a batch's colour groups share, written with the first colour's draft. Additive; drops nothing.
ALTER TABLE "ListingBatchGroup" ADD COLUMN "familyId" TEXT;
