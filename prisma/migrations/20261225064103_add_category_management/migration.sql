BEGIN;

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "color" VARCHAR(7) NOT NULL DEFAULT '#64748b',
ADD COLUMN     "icon" VARCHAR(32) NOT NULL DEFAULT 'circle';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "categoryDefaultsInitializedAt" TIMESTAMPTZ(3);

ALTER TABLE "Category" ADD CONSTRAINT "Category_color_check"
  CHECK ("color" ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE "Category" ADD CONSTRAINT "Category_icon_check"
  CHECK ("icon" IN ('circle', 'utensils', 'car', 'shopping-bag', 'house', 'lightbulb',
    'heart-pulse', 'clapperboard', 'graduation-cap', 'plane', 'briefcase-business',
    'building-2', 'laptop', 'trending-up'));

ALTER TABLE "TransactionRevision" ADD COLUMN "categoryId" UUID;
ALTER TABLE "TransactionRevision" DISABLE TRIGGER "TransactionRevision_immutable";
UPDATE "TransactionRevision"
SET "categoryId" = ("snapshot"->>'categoryId')::uuid;
ALTER TABLE "TransactionRevision" ENABLE TRIGGER "TransactionRevision_immutable";
ALTER TABLE "TransactionRevision" ADD CONSTRAINT "TransactionRevision_category_snapshot_check"
  CHECK (("snapshot"->>'categoryId') IS NOT DISTINCT FROM "categoryId"::text);
CREATE INDEX "TransactionRevision_categoryId_idx" ON "TransactionRevision"("categoryId");
ALTER TABLE "TransactionRevision" ADD CONSTRAINT "TransactionRevision_categoryId_fkey"
  FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Match existing categories by type and case-insensitive trimmed name, including archived ones.
INSERT INTO "Category" ("id", "userId", "name", "type", "color", "icon", "createdAt", "updatedAt")
SELECT gen_random_uuid(), u."id", defaults."name", defaults."type"::"CategoryType",
       defaults."color", defaults."icon", now(), now()
FROM "User" u
CROSS JOIN (VALUES
  ('Food', 'EXPENSE', '#ea580c', 'utensils'),
  ('Transportation', 'EXPENSE', '#2563eb', 'car'),
  ('Shopping', 'EXPENSE', '#db2777', 'shopping-bag'),
  ('Housing', 'EXPENSE', '#7c3aed', 'house'),
  ('Utilities', 'EXPENSE', '#ca8a04', 'lightbulb'),
  ('Healthcare', 'EXPENSE', '#dc2626', 'heart-pulse'),
  ('Entertainment', 'EXPENSE', '#c026d3', 'clapperboard'),
  ('Education', 'EXPENSE', '#4f46e5', 'graduation-cap'),
  ('Travel', 'EXPENSE', '#0891b2', 'plane'),
  ('Other', 'EXPENSE', '#64748b', 'circle'),
  ('Salary', 'INCOME', '#059669', 'briefcase-business'),
  ('Business', 'INCOME', '#0f766e', 'building-2'),
  ('Freelance', 'INCOME', '#0284c7', 'laptop'),
  ('Investment Income', 'INCOME', '#16a34a', 'trending-up'),
  ('Other', 'INCOME', '#64748b', 'circle')
) AS defaults("name", "type", "color", "icon")
WHERE NOT EXISTS (
  SELECT 1 FROM "Category" c
  WHERE c."userId" = u."id" AND c."type" = defaults."type"::"CategoryType"
    AND lower(btrim(c."name")) = lower(defaults."name")
);

UPDATE "User" SET "categoryDefaultsInitializedAt" = now()
WHERE "categoryDefaultsInitializedAt" IS NULL;

COMMIT;
