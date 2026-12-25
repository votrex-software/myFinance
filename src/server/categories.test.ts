import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { transactionSchema } from "../lib/transactions";
import { testDatabaseUrl } from "../../tests/support/test-database";
import { createAccount } from "./accounts";
import { archiveCategory, createCategory, deleteCategory, listCategories, updateCategory } from "./categories";
import { deleteBudget, listBudgets } from "./budgets";
import { createTransaction, updateTransaction } from "./transactions";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
let userId = "";
let mmk = "";
let usd = "";
const expense = { name: "Meals", type: "EXPENSE" as const, color: "#ea580c", icon: "utensils" as const };

beforeEach(async () => {
  if (await prisma.user.count() !== 0) throw new Error("The disposable test database must not contain a user.");
  userId = (await prisma.user.create({ data: { email: `${randomUUID()}@example.invalid` } })).id;
  mmk = (await createAccount(prisma, userId, { name: "Cash", type: "CASH", currency: "MMK", openingBalance: "0" })).id;
  usd = (await createAccount(prisma, userId, { name: "USD", type: "BANK", currency: "USD", openingBalance: "0" })).id;
});

afterEach(async () => {
  if (!userId) return;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`ALTER TABLE "TransactionRevision" DISABLE TRIGGER "TransactionRevision_immutable"`;
    await tx.transactionRevision.deleteMany({ where: { transaction: { userId } } });
    await tx.$executeRaw`ALTER TABLE "TransactionRevision" ENABLE TRIGGER "TransactionRevision_immutable"`;
    await tx.transaction.deleteMany({ where: { userId } });
    await tx.recurringTransaction.deleteMany({ where: { userId } });
    await tx.budget.deleteMany({ where: { userId } });
    await tx.category.deleteMany({ where: { userId } });
    await tx.account.deleteMany({ where: { userId } });
    await tx.user.delete({ where: { id: userId } });
  });
  userId = "";
});

afterAll(async () => { await prisma.$disconnect(); });

describe("category management", () => {
  it("sums non-voided expenses exactly by currency, including future transactions", async () => {
    const category = await createCategory(prisma, userId, expense);
    await prisma.transaction.createMany({ data: [
      { userId, accountId: mmk, categoryId: category.id, type: "EXPENSE", amount: "100000000000000000000000", occurredAt: new Date("2099-01-01") },
      { userId, accountId: mmk, categoryId: category.id, type: "EXPENSE", amount: "1", occurredAt: new Date("2026-01-01") },
      { userId, accountId: mmk, categoryId: category.id, type: "EXPENSE", amount: "50", occurredAt: new Date(), voidedAt: new Date() },
      { userId, accountId: mmk, categoryId: category.id, type: "INCOME", amount: "1000", occurredAt: new Date() },
      { userId, accountId: usd, categoryId: category.id, type: "EXPENSE", currency: "USD", amount: "1.25", occurredAt: new Date() },
      { userId, accountId: usd, categoryId: category.id, type: "EXPENSE", currency: "USD", amount: "0.75", occurredAt: new Date() },
    ] });
    await archiveCategory(prisma, userId, category.id);
    const [result] = await listCategories(prisma, userId, category.id);
    expect(result.archivedAt).not.toBeNull();
    expect(result.spending.map(({ currency, amount }) => [currency, amount.toFixed()]))
      .toEqual([["MMK", "100000000000000000000001"], ["USD", "2"]]);
    expect(result.hasHistory).toBe(true);
  });

  it("retains and protects category references in transaction revisions after reassignment", async () => {
    const first = await createCategory(prisma, userId, expense);
    const second = await createCategory(prisma, userId, { ...expense, name: "Other expense" });
    const input = transactionSchema.parse({
      type: "EXPENSE", accountId: mmk, categoryId: first.id, destinationAccountId: "", amount: "100",
      exchangeRate: "", date: "2026-01-01", description: "", notes: "",
    });
    const transaction = await createTransaction(prisma, userId, input);
    await updateTransaction(prisma, userId, transaction.id, transaction.updatedAt.toISOString(), { ...input, categoryId: second.id });
    expect(await prisma.transaction.count({ where: { userId, categoryId: first.id } })).toBe(0);
    expect((await listCategories(prisma, userId, first.id))[0].hasHistory).toBe(true);
    await expect(updateCategory(prisma, userId, first.id, { ...expense, type: "INCOME" })).rejects.toThrow("cannot be changed");
    await expect(prisma.category.delete({ where: { id: first.id } })).rejects.toThrow();
    expect(await deleteCategory(prisma, userId, first.id)).toBe("archived");
    expect((await listCategories(prisma, userId, first.id))[0].archivedAt).not.toBeNull();
    const revision = await prisma.transactionRevision.findFirstOrThrow({ where: { transactionId: transaction.id } });
    expect(revision.categoryId).toBe(first.id);
    expect(revision.snapshot).toMatchObject({ categoryId: first.id });
  });

  it("locks type changes for transactions, budgets, and recurring transactions", async () => {
    const used = await createCategory(prisma, userId, expense);
    const budget = await createCategory(prisma, userId, { ...expense, name: "Budget" });
    const recurring = await createCategory(prisma, userId, { ...expense, name: "Recurring" });
    await prisma.transaction.create({ data: { userId, accountId: mmk, categoryId: used.id, type: "EXPENSE", amount: "1", occurredAt: new Date(), voidedAt: new Date() } });
    await prisma.budget.create({ data: { userId, categoryId: budget.id, amount: "0", startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } });
    await prisma.recurringTransaction.create({ data: { userId, accountId: mmk, categoryId: recurring.id, type: "EXPENSE", amount: "1", frequency: "MONTHLY", nextRunAt: new Date() } });
    for (const category of [used, budget, recurring]) {
      await expect(updateCategory(prisma, userId, category.id, { ...expense, name: category.name, type: "INCOME" })).rejects.toThrow("cannot be changed");
      expect((await listCategories(prisma, userId, category.id))[0].hasHistory).toBe(true);
    }
  });

  it("allows unused type changes and enforces ownership", async () => {
    const category = await createCategory(prisma, userId, expense);
    await updateCategory(prisma, userId, category.id, { ...expense, name: "Consulting", type: "INCOME", color: "#112233", icon: "laptop" });
    expect((await listCategories(prisma, userId, category.id))[0]).toMatchObject({ name: "Consulting", type: "INCOME", color: "#112233", icon: "laptop" });
    const stranger = randomUUID();
    expect(await listCategories(prisma, stranger)).toHaveLength(0);
    await expect(updateCategory(prisma, stranger, category.id, expense)).rejects.toThrow("not found");
    await expect(archiveCategory(prisma, stranger, category.id)).rejects.toThrow("not found");
  });

  it("deletes unused categories and archives those referenced by budgets", async () => {
    const unused = await createCategory(prisma, userId, expense);
    await expect(deleteCategory(prisma, randomUUID(), unused.id)).rejects.toThrow("not found");
    expect(await deleteCategory(prisma, userId, unused.id)).toBe("deleted");
    const used = await createCategory(prisma, userId, expense);
    const budget = await prisma.budget.create({ data: { userId, categoryId: used.id, amount: "5", startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } });
    expect(await deleteCategory(prisma, userId, used.id)).toBe("archived");
    expect(await listBudgets(prisma, randomUUID())).toHaveLength(0);
    expect(await deleteBudget(prisma, randomUUID(), budget.id)).toBe(false);
    expect((await listBudgets(prisma, userId)).map((row) => row.id)).toEqual([budget.id]);
    expect(await deleteBudget(prisma, userId, budget.id)).toBe(true);
    expect(await listBudgets(prisma, userId)).toHaveLength(0);
  });
});
