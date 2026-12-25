BEGIN;

ALTER TABLE "User" ADD COLUMN "phoneNumber" TEXT;

CREATE TYPE "DateFormat" AS ENUM ('DD_MM_YYYY', 'MM_DD_YYYY', 'YYYY_MM_DD');
CREATE TYPE "AppLanguage" AS ENUM ('EN', 'MY');
CREATE TYPE "ThemePreference" AS ENUM ('LIGHT', 'DARK', 'SYSTEM');
CREATE TYPE "DebtInterestPreference" AS ENUM ('NONE', 'FIXED', 'MONTHLY', 'ANNUAL');
CREATE TYPE "InterestCalculationMethod" AS ENUM ('SIMPLE', 'COMPOUND');

CREATE TABLE "UserSettings" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "dateFormat" "DateFormat" NOT NULL DEFAULT 'DD_MM_YYYY',
  "language" "AppLanguage" NOT NULL DEFAULT 'EN',
  "theme" "ThemePreference" NOT NULL DEFAULT 'SYSTEM',
  "defaultDebtType" "DebtType" NOT NULL DEFAULT 'RECEIVABLE',
  "defaultInterestType" "DebtInterestPreference" NOT NULL DEFAULT 'NONE',
  "defaultInterestRate" DECIMAL,
  "interestCalculationMethod" "InterestCalculationMethod" NOT NULL DEFAULT 'SIMPLE',
  "allowOverpayment" BOOLEAN NOT NULL DEFAULT false,
  "defaultDueDateDays" INTEGER,
  "enableDueDateReminders" BOOLEAN NOT NULL DEFAULT true,
  "reminderDaysBefore" INTEGER NOT NULL DEFAULT 1,
  "enableDueTodayNotification" BOOLEAN NOT NULL DEFAULT true,
  "enableOverdueNotification" BOOLEAN NOT NULL DEFAULT true,
  "defaultPaymentMethod" "PaymentMethod" NOT NULL DEFAULT 'CASH',
  "receiptPrefix" VARCHAR(12) NOT NULL DEFAULT 'PAY',
  "autoGenerateReceiptNumber" BOOLEAN NOT NULL DEFAULT true,
  "receiptDisplayName" TEXT,
  "receiptContactInformation" TEXT,
  "receiptFooterMessage" TEXT,
  "autoLogoutMinutes" INTEGER NOT NULL DEFAULT 240,
  "lastDataExportAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "UserSettings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UserSettings_userId_key" UNIQUE ("userId"),
  CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT "UserSettings_defaultDueDateDays_check" CHECK ("defaultDueDateDays" IS NULL OR "defaultDueDateDays" BETWEEN 1 AND 3650),
  CONSTRAINT "UserSettings_reminderDaysBefore_check" CHECK ("reminderDaysBefore" BETWEEN 1 AND 365),
  CONSTRAINT "UserSettings_autoLogoutMinutes_check" CHECK ("autoLogoutMinutes" IN (15, 30, 60, 240)),
  CONSTRAINT "UserSettings_receiptPrefix_check" CHECK ("receiptPrefix" ~ '^[A-Z0-9-]{1,12}$'),
  CONSTRAINT "UserSettings_defaultInterestRate_check" CHECK ("defaultInterestRate" IS NULL OR ("defaultInterestRate" >= 0 AND "defaultInterestRate" <= 100)),
  CONSTRAINT "UserSettings_interest_consistency_check" CHECK (
    ("defaultInterestType" = 'NONE' AND "defaultInterestRate" IS NULL)
    OR ("defaultInterestType" <> 'NONE' AND "defaultInterestRate" IS NOT NULL)
  )
);

CREATE TABLE "PaymentReceipt" (
  "id" UUID NOT NULL,
  "paymentId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "receiptNumber" TEXT NOT NULL,
  "prefix" VARCHAR(12) NOT NULL,
  "displayName" TEXT,
  "contactInformation" TEXT,
  "footerMessage" TEXT,
  "issuedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PaymentReceipt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PaymentReceipt_paymentId_key" UNIQUE ("paymentId"),
  CONSTRAINT "PaymentReceipt_userId_receiptNumber_key" UNIQUE ("userId", "receiptNumber"),
  CONSTRAINT "PaymentReceipt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "DebtPayment"("id") ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT "PaymentReceipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT "PaymentReceipt_receiptNumber_check" CHECK (length(trim("receiptNumber")) BETWEEN 1 AND 100)
);
CREATE INDEX "PaymentReceipt_userId_issuedAt_idx" ON "PaymentReceipt"("userId", "issuedAt");

CREATE TABLE "ReceiptCounter" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "prefix" VARCHAR(12) NOT NULL,
  "period" VARCHAR(8) NOT NULL,
  "value" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ReceiptCounter_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReceiptCounter_userId_prefix_period_key" UNIQUE ("userId", "prefix", "period"),
  CONSTRAINT "ReceiptCounter_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT "ReceiptCounter_value_check" CHECK ("value" >= 0),
  CONSTRAINT "ReceiptCounter_period_check" CHECK ("period" ~ '^[0-9]{8}$')
);

COMMIT;
