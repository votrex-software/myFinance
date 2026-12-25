BEGIN;

ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_amount_finite_check"
  CHECK ("amount" < 'Infinity'::numeric);

COMMIT;
