-- ai-listing-assist U4 (D15): the fields of a product still holding an AI suggestion, each mapped to the
-- "Writing" id whose value it holds. Additive, safe for blue-green; drops and discards nothing.
ALTER TABLE "Product" ADD COLUMN "suggestionMarks" JSONB NOT NULL DEFAULT '{}';
