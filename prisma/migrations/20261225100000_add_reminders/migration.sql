CREATE TYPE "ReminderType" AS ENUM ('BEFORE_DUE_DATE', 'ON_DUE_DATE', 'OVERDUE', 'CUSTOM');
CREATE TYPE "ReminderStatus" AS ENUM ('PENDING', 'COMPLETED', 'CANCELLED');

CREATE UNIQUE INDEX "Debt_id_userId_key" ON "Debt"("id", "userId");

CREATE TABLE "Reminder" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "debtId" UUID NOT NULL,
  "reminderDate" DATE NOT NULL,
  "reminderType" "ReminderType" NOT NULL,
  "message" TEXT NOT NULL,
  "status" "ReminderStatus" NOT NULL DEFAULT 'PENDING',
  "cancellationReason" TEXT,
  "completedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Reminder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "Reminder_debtId_userId_fkey" FOREIGN KEY ("debtId", "userId") REFERENCES "Debt"("id", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "Reminder_message_check" CHECK (length(trim("message")) BETWEEN 1 AND 1000),
  CONSTRAINT "Reminder_status_check" CHECK (
    ("status" = 'PENDING' AND "completedAt" IS NULL AND "cancellationReason" IS NULL)
    OR ("status" = 'COMPLETED' AND "completedAt" IS NOT NULL AND "cancellationReason" IS NULL)
    OR ("status" = 'CANCELLED' AND "completedAt" IS NULL AND "cancellationReason" IS NOT NULL)
  )
);
CREATE INDEX "Reminder_userId_status_reminderDate_idx" ON "Reminder"("userId", "status", "reminderDate");
CREATE INDEX "Reminder_debtId_userId_idx" ON "Reminder"("debtId", "userId");
CREATE UNIQUE INDEX "Reminder_unique_scheduled_event" ON "Reminder"("userId", "debtId", "reminderType", "reminderDate")
  WHERE "status" <> 'CANCELLED';

CREATE OR REPLACE FUNCTION "Debt_protect_history"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM "DebtPayment" WHERE "debtId" = OLD."id" AND "userId" = OLD."userId")
      OR EXISTS (SELECT 1 FROM "Reminder" WHERE "debtId" = OLD."id" AND "userId" = OLD."userId") THEN
      RAISE EXCEPTION 'Debt records with payment or reminder history cannot be deleted';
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
