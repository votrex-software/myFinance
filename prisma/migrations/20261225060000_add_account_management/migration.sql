-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('CASH', 'BANK', 'SAVINGS', 'CREDIT_CARD', 'OTHER');

-- AlterTable
ALTER TABLE "Account" ADD COLUMN     "openingBalance" DECIMAL NOT NULL DEFAULT 0,
ADD COLUMN     "type" "AccountType" NOT NULL DEFAULT 'OTHER';

ALTER TABLE "Account" ADD CONSTRAINT "Account_openingBalance_check"
  CHECK ("openingBalance" <> 'NaN'::numeric
    AND abs("openingBalance") < 1000000000000000000000000
    AND ("currency" <> 'MMK' OR "openingBalance" = trunc("openingBalance")));
