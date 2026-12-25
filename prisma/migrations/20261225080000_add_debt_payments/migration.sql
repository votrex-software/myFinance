BEGIN;

CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'MOBILE_WALLET', 'OTHER');
CREATE UNIQUE INDEX "Debt_id_userId_currency_key" ON "Debt"("id", "userId", "currency");

CREATE TABLE "DebtPayment" (
  "id" UUID NOT NULL,
  "debtId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "currency" VARCHAR(3) NOT NULL,
  "amount" DECIMAL NOT NULL,
  "paymentDate" DATE NOT NULL,
  "paymentMethod" "PaymentMethod" NOT NULL,
  "referenceNumber" TEXT,
  "notes" TEXT,
  "voidedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "DebtPayment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DebtPayment_debtId_userId_currency_fkey" FOREIGN KEY ("debtId", "userId", "currency") REFERENCES "Debt"("id", "userId", "currency") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "DebtPayment_amount_check" CHECK ("amount" > 0 AND "amount" < 1000000000000000000000000 AND ("currency" <> 'MMK' OR "amount" = trunc("amount")))
);
CREATE INDEX "DebtPayment_debtId_userId_currency_paymentDate_idx" ON "DebtPayment"("debtId", "userId", "currency", "paymentDate");

CREATE TABLE "DebtPaymentRevision" (
  "id" UUID NOT NULL,
  "paymentId" UUID NOT NULL,
  "action" TEXT NOT NULL,
  "snapshot" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DebtPaymentRevision_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DebtPaymentRevision_action_check" CHECK ("action" IN ('EDIT', 'VOID')),
  CONSTRAINT "DebtPaymentRevision_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "DebtPayment"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "DebtPaymentRevision_paymentId_createdAt_idx" ON "DebtPaymentRevision"("paymentId", "createdAt");

CREATE FUNCTION "DebtPayment_protect_history"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Payment records cannot be deleted';
  END IF;
  IF OLD."voidedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'Voided payments cannot be changed';
  END IF;
  IF NEW."debtId" IS DISTINCT FROM OLD."debtId"
    OR NEW."userId" IS DISTINCT FROM OLD."userId"
    OR NEW."currency" IS DISTINCT FROM OLD."currency" THEN
    RAISE EXCEPTION 'Payment debt, owner, and currency cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "DebtPayment_protect_history" BEFORE UPDATE OR DELETE ON "DebtPayment"
  FOR EACH ROW EXECUTE FUNCTION "DebtPayment_protect_history"();

CREATE FUNCTION "DebtPaymentRevision_immutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Payment revisions are immutable';
END;
$$;
CREATE TRIGGER "DebtPaymentRevision_immutable" BEFORE UPDATE OR DELETE ON "DebtPaymentRevision"
  FOR EACH ROW EXECUTE FUNCTION "DebtPaymentRevision_immutable"();

COMMIT;
