-- social-selling inbox-core unit 2 (D8, D11; decisions Q17, Q23): the change feed's numbers commit in
-- order per shop, and search reaches a handle and a phone's last four digits on an index. Additive
-- only: one function, two triggers, two indexes; no DROP.

-- Every write to a conversation or message takes its changeSeq here, after a per-shop lock held to
-- commit, so no number of one shop can commit after a higher one: the feed's cursor never passes a
-- change still in flight (Q17). Writers need do nothing; an explicit nextval is overwritten. An
-- update that changes nothing but updatedAt (a re-delivered fact's upsert) or waitingEmittedAt (the
-- cross-shop waiting sweep, which no screen shows and which must not take shop locks) keeps its number.
CREATE FUNCTION inbox_take_change_seq() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."changeSeq" = OLD."changeSeq"
     AND (to_jsonb(NEW) - 'updatedAt' - 'waitingEmittedAt') = (to_jsonb(OLD) - 'updatedAt' - 'waitingEmittedAt') THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('inbox-feed:' || NEW."orgId", 0));
  NEW."changeSeq" := nextval(pg_get_serial_sequence(quote_ident(TG_TABLE_NAME), 'changeSeq'));
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Conversation_change_seq" BEFORE INSERT OR UPDATE ON "Conversation"
  FOR EACH ROW EXECUTE FUNCTION inbox_take_change_seq();

CREATE TRIGGER "Message_change_seq" BEFORE INSERT OR UPDATE ON "Message"
  FOR EACH ROW EXECUTE FUNCTION inbox_take_change_seq();

-- Search (D8): a handle by prefix, a phone by its last four digits, each within one shop.
CREATE INDEX "Conversation_person_handle_idx" ON "Conversation"("orgId", lower("personHandle") text_pattern_ops);
CREATE INDEX "Conversation_phone_last4_idx" ON "Conversation"("orgId", right("personPhone", 4));
