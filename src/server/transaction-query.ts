import { Prisma, type PrismaClient } from "../generated/prisma/client";
import type { TransactionFilters } from "../lib/transaction-filters";
import { yangonDateBoundary } from "../lib/transactions";

export const transactionPageSize = 20;

export async function listTransactions(prisma: PrismaClient, userId: string, filters: TransactionFilters) {
  const conditions: Prisma.TransactionWhereInput[] = [];
  if (filters.account) conditions.push({ OR: [{ accountId: filters.account }, { destinationAccountId: filters.account }] });
  if (filters.category) conditions.push({ categoryId: filters.category });
  if (filters.q) conditions.push({ OR: [
    { description: { contains: filters.q, mode: "insensitive" } },
    { notes: { contains: filters.q, mode: "insensitive" } },
  ] });
  if (filters.from || filters.to) {
    conditions.push({ occurredAt: {
      ...(filters.from ? { gte: yangonDateBoundary(filters.from) } : {}),
      ...(filters.to ? { lt: yangonDateBoundary(filters.to, true) } : {}),
    } });
  }
  const where: Prisma.TransactionWhereInput = { userId, AND: conditions };
  const direction = filters.sort === "oldest" ? "asc" : "desc";
  return prisma.$transaction(async (tx) => {
    const transactions = await tx.transaction.findMany({
      where,
      orderBy: [{ occurredAt: direction }, { id: direction }],
      skip: (filters.page - 1) * transactionPageSize,
      take: transactionPageSize,
    });
    const count = await tx.transaction.count({ where });
    const accountIds = [...new Set(transactions.flatMap((item) => [item.accountId, ...(item.destinationAccountId ? [item.destinationAccountId] : [])]))];
    const categoryIds = [...new Set(transactions.flatMap((item) => item.categoryId ? [item.categoryId] : []))];
    const accounts = await tx.account.findMany({ where: { userId, id: { in: accountIds } }, select: { id: true, name: true } });
    const categories = await tx.category.findMany({ where: { userId, id: { in: categoryIds } }, select: { id: true, name: true } });
    const accountMap = new Map(accounts.map((account) => [account.id, account]));
    const categoryMap = new Map(categories.map((category) => [category.id, category]));
    return {
      count,
      transactions: transactions.map((item) => {
        const account = accountMap.get(item.accountId);
        const destinationAccount = item.destinationAccountId ? accountMap.get(item.destinationAccountId) : null;
        const category = item.categoryId ? categoryMap.get(item.categoryId) : null;
        if (!account || (item.destinationAccountId && !destinationAccount) || (item.categoryId && !category)) {
          throw new Error("Transaction references an unavailable account or category.");
        }
        return { ...item, account, destinationAccount, category };
      }),
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function transactionOptions(prisma: PrismaClient, userId: string) {
  const [accounts, categories] = await Promise.all([
    prisma.account.findMany({ where: { userId }, select: { id: true, name: true, currency: true, archivedAt: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }),
    prisma.category.findMany({ where: { userId }, select: { id: true, name: true, type: true, archivedAt: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }),
  ]);
  return {
    accounts: accounts.map(({ archivedAt, ...account }) => ({ ...account, archived: archivedAt !== null })),
    categories: categories.map(({ archivedAt, ...category }) => ({ ...category, archived: archivedAt !== null })),
  };
}
