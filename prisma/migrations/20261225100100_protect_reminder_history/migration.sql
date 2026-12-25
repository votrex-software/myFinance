CREATE FUNCTION "Reminder_protect_history"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Reminder history cannot be deleted';
  END IF;
  IF OLD."status" <> 'PENDING' THEN
    RAISE EXCEPTION 'Completed or cancelled reminder history cannot be changed';
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id"
    OR NEW."userId" IS DISTINCT FROM OLD."userId"
    OR NEW."debtId" IS DISTINCT FROM OLD."debtId"
    OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'Reminder identity cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "Reminder_protect_history" BEFORE UPDATE OR DELETE ON "Reminder"
  FOR EACH ROW EXECUTE FUNCTION "Reminder_protect_history"();
