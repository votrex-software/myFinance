import { Prisma, type PrismaClient } from "../generated/prisma/client";
import { budgetSchema, type BudgetInput } from "../lib/budgets";
import { databaseDate, dateValue } from "../lib/debts";
import { yangonDateBoundary } from "../lib/transactions";

export class BudgetError extends Error {}

export type BudgetSummary = {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryArchived: boolean;
  amount: Prisma.Decimal;
  currency: string;
  startDate: Date;
  endDate: Date;
  spent: Prisma.Decimal;
};

function validateInput(input: BudgetInput) {
  const parsed = budgetSchema.safeParse(input);
  if (!parsed.success) throw new BudgetError(parsed.error.issues[0]?.message ?? "Invalid budget.");
  return parsed.data;
}

async function prepare(
  tx: Prisma.TransactionClient,
  userId: string,
  input: BudgetInput,
  previous?: { categoryId: string },
) {
  const categories = await tx.$queryRaw<{ id: string; type: string; archivedAt: Date | null }[]>`
    SELECT "id", "type", "archivedAt" FROM "Category"
    WHERE "id" = ${input.categoryId}::uuid AND "userId" = ${userId}::uuid FOR UPDATE
  `;
  const category = categories[0];
  if (!category || category.type !== "EXPENSE") throw new BudgetError("Select an expense category you own.");
  if (category.archivedAt && category.id !== previous?.categoryId) {
    throw new BudgetError("Cannot use an archived category for a budget.");
  }
  return {
    categoryId: category.id,
    amount: new Prisma.Decimal(input.amount),
    currency: input.currency,
    startDate: databaseDate(input.startDate),
    endDate: databaseDate(input.endDate),
  };
}

export async function listBudgets(prisma: PrismaClient, userId: string, budgetId: string | null = null): Promise<BudgetSummary[]> {
  const budgets = await prisma.budget.findMany({
    where: { userId, ...(budgetId ? { id: budgetId } : {}) },
    include: { category: { select: { name: true, archivedAt: true } } },
    orderBy: [{ startDate: "desc" }, { id: "desc" }],
  });
  return Promise.all(budgets.map(async (budget) => {
    const [start, end] = [yangonDateBoundary(dateValue(budget.startDate)), yangonDateBoundary(dateValue(budget.endDate), true)];
    const spending = await prisma.transaction.aggregate({
      where: {
        userId,
        categoryId: budget.categoryId,
        type: "EXPENSE",
        voidedAt: null,
        currency: budget.currency,
        occurredAt: { gte: start, lt: end },
      },
      _sum: { amount: true },
    });
    return {
      id: budget.id,
      categoryId: budget.categoryId,
      categoryName: budget.category.name,
      categoryArchived: budget.category.archivedAt !== null,
      amount: budget.amount,
      currency: budget.currency,
      startDate: budget.startDate,
      endDate: budget.endDate,
      spent: spending._sum.amount ?? new Prisma.Decimal(0),
    };
  }));
}

export async function budgetCategoryOptions(prisma: PrismaClient, userId: string, currentCategoryId: string | null = null) {
  const categories = await prisma.category.findMany({
    where: { userId, type: "EXPENSE" },
    select: { id: true, name: true, archivedAt: true },
    orderBy: [{ archivedAt: "asc" }, { name: "asc" }, { id: "asc" }],
  });
  return categories
    .filter((category) => !category.archivedAt || category.id === currentCategoryId)
    .map((category) => ({ id: category.id, name: category.name, archived: category.archivedAt !== null }));
}

export async function createBudget(prisma: PrismaClient, userId: string, input: BudgetInput, id?: string) {
  const validated = validateInput(input);
  return prisma.$transaction(async (tx) => {
    const data = await prepare(tx, userId, validated);
    return tx.budget.create({ data: { ...data, userId, ...(id ? { id } : {}) } });
  });
}

export async function updateBudget(prisma: PrismaClient, userId: string, id: string, input: BudgetInput) {
  const validated = validateInput(input);
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Budget" WHERE "id" = ${id}::uuid AND "userId" = ${userId}::uuid FOR UPDATE
    `;
    if (!locked.length) throw new BudgetError("Budget not found.");
    const previous = await tx.budget.findFirstOrThrow({ where: { id, userId } });
    const data = await prepare(tx, userId, validated, previous);
    return tx.budget.update({ where: { id }, data });
  });
}

export async function deleteBudget(prisma: PrismaClient, userId: string, id: string) {
  const result = await prisma.budget.deleteMany({ where: { id, userId } });
  return result.count === 1;
}
