BEGIN;

-- DropForeignKey
ALTER TABLE "Transaction" DROP CONSTRAINT "Transaction_destinationAccountId_userId_currency_fkey";

-- DropIndex
DROP INDEX "Transaction_destinationAccountId_userId_currency_idx";

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "destinationAmount" DECIMAL,
ADD COLUMN     "destinationCurrency" VARCHAR(3),
ADD COLUMN     "exchangeRate" DECIMAL,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "voidedAt" TIMESTAMPTZ(3);

-- Existing transfers are same-currency transfers under the previous constraint.
UPDATE "Transaction"
SET "destinationCurrency" = "currency", "destinationAmount" = "amount", "exchangeRate" = 1
WHERE "type" = 'TRANSFER';

ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_transfer_amounts_check" CHECK (
  ("type" = 'TRANSFER'
    AND "destinationCurrency" IS NOT NULL
    AND "destinationAmount" IS NOT NULL
    AND "destinationAmount" > 0
    AND "destinationAmount" < 'Infinity'::numeric
    AND "exchangeRate" IS NOT NULL
    AND "exchangeRate" > 0
    AND "exchangeRate" < 'Infinity'::numeric
    AND ("destinationCurrency" <> 'MMK' OR "destinationAmount" = trunc("destinationAmount"))
    AND ("currency" <> "destinationCurrency" OR ("exchangeRate" = 1 AND "destinationAmount" = "amount")))
  OR
  ("type" <> 'TRANSFER' AND "destinationCurrency" IS NULL AND "destinationAmount" IS NULL AND "exchangeRate" IS NULL)
);

-- CreateTable
CREATE TABLE "TransactionRevision" (
    "id" UUID NOT NULL,
    "transactionId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransactionRevision_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TransactionRevision_action_check" CHECK ("action" IN ('EDIT', 'VOID'))
);

-- CreateIndex
CREATE INDEX "TransactionRevision_transactionId_createdAt_idx" ON "TransactionRevision"("transactionId", "createdAt");

-- CreateIndex
CREATE INDEX "Transaction_destinationAccountId_userId_destinationCurrency_idx" ON "Transaction"("destinationAccountId", "userId", "destinationCurrency");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_destinationAccountId_userId_destinationCurrenc_fkey" FOREIGN KEY ("destinationAccountId", "userId", "destinationCurrency") REFERENCES "Account"("id", "userId", "currency") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TransactionRevision" ADD CONSTRAINT "TransactionRevision_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

COMMIT;
