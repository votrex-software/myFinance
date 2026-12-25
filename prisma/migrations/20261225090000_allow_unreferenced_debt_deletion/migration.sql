CREATE OR REPLACE FUNCTION "Debt_protect_history"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM "DebtPayment" WHERE "debtId" = OLD."id" AND "userId" = OLD."userId") THEN
      RAISE EXCEPTION 'Debt records with payment history cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW."principalAmount" IS DISTINCT FROM OLD."principalAmount"
    OR NEW."currency" IS DISTINCT FROM OLD."currency"
    OR NEW."debtType" IS DISTINCT FROM OLD."debtType"
    OR NEW."contactId" IS DISTINCT FROM OLD."contactId"
    OR NEW."userId" IS DISTINCT FROM OLD."userId" THEN
    RAISE EXCEPTION 'Debt principal, currency, direction, owner, and contact cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;
