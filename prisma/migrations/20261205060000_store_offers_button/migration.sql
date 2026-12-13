-- The store page's "Get offers on WhatsApp" switch (audience Q39). Default true: every shop that shows the button keeps it.
ALTER TABLE "OrgProfile" ADD COLUMN "offersButton" BOOLEAN NOT NULL DEFAULT true;
