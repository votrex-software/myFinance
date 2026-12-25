import { Prisma, type CategoryType, type PrismaClient } from "../generated/prisma/client";
import { categoryIconSchema, categorySchema, type CategoryIconName, type CategoryInput } from "../lib/categories";

export class CategoryError extends Error {}

type CategoryRow = {
  id: string;
  name: string;
  type: CategoryType;
  color: string;
  icon: string;
  archivedAt: Date | null;
  hasHistory: boolean;
  spendingCurrency: string | null;
  spendingAmount: Prisma.Decimal | null;
};

export type CategorySummary = {
  id: string;
  name: string;
  type: CategoryType;
  color: string;
  icon: CategoryIconName;
  archivedAt: Date | null;
  hasHistory: boolean;
  spending: { currency: string; amount: Prisma.Decimal }[];
};

function validateInput(input: CategoryInput) {
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) throw new CategoryError(parsed.error.issues[0]?.message ?? "Invalid category.");
  return parsed.data;
}

export async function listCategories(prisma: PrismaClient, userId: string, categoryId: string | null = null) {
  const rows = await prisma.$queryRaw<CategoryRow[]>`
    SELECT c."id", c."name", c."type", c."color", c."icon", c."archivedAt",
      (EXISTS (SELECT 1 FROM "Transaction" t WHERE t."userId" = c."userId" AND t."categoryId" = c."id")
       OR EXISTS (SELECT 1 FROM "TransactionRevision" r WHERE r."categoryId" = c."id")
       OR EXISTS (SELECT 1 FROM "RecurringTransaction" r WHERE r."userId" = c."userId" AND r."categoryId" = c."id")
       OR EXISTS (SELECT 1 FROM "Budget" b WHERE b."userId" = c."userId" AND b."categoryId" = c."id")) AS "hasHistory",
      totals."currency" AS "spendingCurrency", totals."amount" AS "spendingAmount"
    FROM "Category" c
    LEFT JOIN (
      SELECT "userId", "categoryId", "currency", SUM("amount") AS "amount"
      FROM "Transaction"
      WHERE "userId" = ${userId}::uuid AND "type" = 'EXPENSE' AND "voidedAt" IS NULL AND "categoryId" IS NOT NULL
      GROUP BY "userId", "categoryId", "currency"
    ) totals ON totals."userId" = c."userId" AND totals."categoryId" = c."id"
    WHERE c."userId" = ${userId}::uuid AND (${categoryId}::uuid IS NULL OR c."id" = ${categoryId}::uuid)
    ORDER BY c."archivedAt" NULLS FIRST, c."type", c."name", c."id", totals."currency"
  `;
  const categories = new Map<string, CategorySummary>();
  for (const row of rows) {
    let category = categories.get(row.id);
    if (!category) {
      category = {
        id: row.id, name: row.name, type: row.type, color: row.color,
        icon: categoryIconSchema.parse(row.icon), archivedAt: row.archivedAt,
        hasHistory: row.hasHistory, spending: [],
      };
      categories.set(row.id, category);
    }
    if (row.spendingCurrency && row.spendingAmount) {
      category.spending.push({ currency: row.spendingCurrency, amount: row.spendingAmount });
    } else if (row.spendingCurrency !== null || row.spendingAmount !== null) {
      throw new Error("Category spending data is incomplete.");
    }
  }
  return [...categories.values()];
}

export async function createCategory(prisma: PrismaClient, userId: string, input: CategoryInput, id?: string) {
  const validated = validateInput(input);
  return prisma.category.create({ data: { ...validated, userId, ...(id ? { id } : {}) } });
}

export async function updateCategory(prisma: PrismaClient, userId: string, id: string, input: CategoryInput) {
  const validated = validateInput(input);
  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Category" WHERE "id" = ${id}::uuid AND "userId" = ${userId}::uuid FOR UPDATE
    `;
    if (!locked.length) throw new CategoryError("Category not found.");
    const category = await tx.category.findFirstOrThrow({ where: { id, userId } });
    if (category.type !== validated.type) {
      const transaction = await tx.transaction.findFirst({ where: { userId, categoryId: id }, select: { id: true } });
      const revision = await tx.transactionRevision.findFirst({ where: { categoryId: id }, select: { id: true } });
      const recurring = await tx.recurringTransaction.findFirst({ where: { userId, categoryId: id }, select: { id: true } });
      const budget = await tx.budget.findFirst({ where: { userId, categoryId: id }, select: { id: true } });
      if (transaction || revision || recurring || budget) {
        throw new CategoryError("Category type cannot be changed after it is referenced by financial records.");
      }
    }
    await tx.category.update({ where: { id }, data: validated });
  });
}

export async function archiveCategory(prisma: PrismaClient, userId: string, id: string) {
  const result = await prisma.category.updateMany({
    where: { id, userId, archivedAt: null },
    data: { archivedAt: new Date() },
  });
  if (!result.count) throw new CategoryError("Category not found or already archived.");
}

export async function deleteCategory(prisma: PrismaClient, userId: string, id: string) {
  return prisma.$transaction(async (tx) => {
    const [category] = await tx.$queryRaw<{ archivedAt: Date | null }[]>`
      SELECT "archivedAt" FROM "Category" WHERE "id" = ${id}::uuid AND "userId" = ${userId}::uuid FOR UPDATE
    `;
    if (!category) throw new CategoryError("Category not found.");
    const [history] = await tx.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM "Transaction" WHERE "userId" = ${userId}::uuid AND "categoryId" = ${id}::uuid)
        OR EXISTS (SELECT 1 FROM "TransactionRevision" WHERE "categoryId" = ${id}::uuid)
        OR EXISTS (SELECT 1 FROM "RecurringTransaction" WHERE "userId" = ${userId}::uuid AND "categoryId" = ${id}::uuid)
        OR EXISTS (SELECT 1 FROM "Budget" WHERE "userId" = ${userId}::uuid AND "categoryId" = ${id}::uuid) AS "exists"
    `;
    if (history.exists) {
      if (category.archivedAt) throw new CategoryError("This category has history and is already archived.");
      await tx.category.update({ where: { id }, data: { archivedAt: new Date() } });
      return "archived" as const;
    }
    await tx.category.delete({ where: { id } });
    return "deleted" as const;
  });
}
