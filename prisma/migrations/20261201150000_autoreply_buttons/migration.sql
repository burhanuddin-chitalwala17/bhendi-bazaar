-- social-selling/enquiry-autoreplies unit 3: the reply buttons an automatic message carries (D7, Q6, Q9).
-- Additive: one nullable column. Nothing dropped.
ALTER TABLE "Message" ADD COLUMN "buttons" JSONB;
