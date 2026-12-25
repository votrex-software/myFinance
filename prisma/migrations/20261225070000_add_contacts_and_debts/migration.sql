BEGIN;

CREATE TYPE "ContactType" AS ENUM ('PERSONAL', 'BUSINESS');
CREATE TYPE "DebtType" AS ENUM ('RECEIVABLE', 'PAYABLE');
CREATE TYPE "DebtInterestType" AS ENUM ('NONE');

CREATE TABLE "Contact" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "contactType" "ContactType" NOT NULL,
  "phoneNumber" TEXT,
  "email" TEXT,
  "address" TEXT,
  "notes" TEXT,
  "archivedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "Contact_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Contact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "Contact_id_userId_key" ON "Contact"("id", "userId");
CREATE INDEX "Contact_userId_name_idx" ON "Contact"("userId", "name");

CREATE TABLE "Debt" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "contactId" UUID NOT NULL,
  "debtType" "DebtType" NOT NULL,
  "title" TEXT NOT NULL,
  "principalAmount" DECIMAL NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'MMK',
  "startDate" DATE NOT NULL,
  "dueDate" DATE,
  "interestType" "DebtInterestType" NOT NULL DEFAULT 'NONE',
  "interestRate" DECIMAL,
  "notes" TEXT,
  "archivedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "Debt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Debt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "Debt_contactId_userId_fkey" FOREIGN KEY ("contactId", "userId") REFERENCES "Contact"("id", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "Debt_principal_check" CHECK ("principalAmount" > 0 AND "principalAmount" < 1000000000000000000000000 AND ("currency" <> 'MMK' OR "principalAmount" = trunc("principalAmount"))),
  CONSTRAINT "Debt_interest_check" CHECK ("interestType" = 'NONE' AND "interestRate" IS NULL),
  CONSTRAINT "Debt_dates_check" CHECK ("dueDate" IS NULL OR "dueDate" >= "startDate")
);
CREATE INDEX "Debt_userId_dueDate_idx" ON "Debt"("userId", "dueDate");
CREATE INDEX "Debt_contactId_userId_idx" ON "Debt"("contactId", "userId");

CREATE FUNCTION "Debt_protect_history"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Debt records cannot be deleted';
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
CREATE TRIGGER "Debt_protect_history" BEFORE UPDATE OR DELETE ON "Debt"
  FOR EACH ROW EXECUTE FUNCTION "Debt_protect_history"();

COMMIT;
