BEGIN;

CREATE FUNCTION "prevent_transaction_revision_changes"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Transaction revisions are immutable' USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

CREATE TRIGGER "TransactionRevision_immutable"
BEFORE UPDATE OR DELETE ON "TransactionRevision"
FOR EACH ROW EXECUTE FUNCTION "prevent_transaction_revision_changes"();

COMMIT;
