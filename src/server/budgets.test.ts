import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { testDatabaseUrl } from "../../tests/support/test-database";
import { createAccount } from "./accounts";
import { archiveCategory, createCategory } from "./categories";
import { budgetCategoryOptions, createBudget, deleteBudget, listBudgets, updateBudget } from "./budgets";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
let userId = "";
let mmk = "";
let usd = "";
const expense = { name: "Meals", type: "EXPENSE" as const, color: "#ea580c", icon: "utensils" as const };
const budget = {
  amount: "1000",
  currency: "MMK",
  startDate: "2026-01-01",
  endDate: "2026-01-31",
};

beforeEach(async () => {
  if (await prisma.user.count() !== 0) throw new Error("The disposable test database must not contain a user.");
  userId = (await prisma.user.create({ data: { email: `${randomUUID()}@example.invalid` } })).id;
  mmk = (await createAccount(prisma, userId, { name: "Cash", type: "CASH", currency: "MMK", openingBalance: "0" })).id;
  usd = (await createAccount(prisma, userId, { name: "USD", type: "BANK", currency: "USD", openingBalance: "0" })).id;
});

afterEach(async () => {
  if (!userId) return;
  await prisma.transaction.deleteMany({ where: { userId } });
  await prisma.budget.deleteMany({ where: { userId } });
  await prisma.category.deleteMany({ where: { userId } });
  await prisma.account.deleteMany({ where: { userId } });
  await prisma.user.delete({ where: { id: userId } });
  userId = "";
});

afterAll(async () => { await prisma.$disconnect(); });

describe("budget management", () => {
  it("sums matching non-voided expenses by category, currency, and inclusive Yangon dates", async () => {
    const category = await createCategory(prisma, userId, expense);
    const otherCategory = await createCategory(prisma, userId, { ...expense, name: "Other expense" });
    const current = await createBudget(prisma, userId, { ...budget, categoryId: category.id });
    const future = await createBudget(prisma, userId, {
      categoryId: category.id, amount: "500", currency: "MMK", startDate: "2099-01-01", endDate: "2099-01-31",
    });
    await prisma.transaction.createMany({ data: [
      { userId, accountId: mmk, categoryId: category.id, type: "EXPENSE", amount: "100", occurredAt: new Date("2025-12-31T17:30:00.000Z") },
      { userId, accountId: mmk, categoryId: category.id, type: "EXPENSE", amount: "50", occurredAt: new Date("2026-01-31T17:29:59.999Z") },
      { userId, accountId: mmk, categoryId: category.id, type: "EXPENSE", amount: "25", occurredAt: new Date("2026-01-31T17:30:00.000Z") },
      { userId, accountId: mmk, categoryId: category.id, type: "EXPENSE", amount: "40", occurredAt: new Date("2025-12-31T17:29:59.999Z") },
      { userId, accountId: mmk, categoryId: category.id, type: "EXPENSE", amount: "500", occurredAt: new Date("2026-01-15T00:00:00.000Z"), voidedAt: new Date() },
      { userId, accountId: mmk, categoryId: category.id, type: "INCOME", amount: "200", occurredAt: new Date("2026-01-15T00:00:00.000Z") },
      { userId, accountId: usd, categoryId: category.id, type: "EXPENSE", currency: "USD", amount: "10", occurredAt: new Date("2026-01-15T00:00:00.000Z") },
      { userId, accountId: mmk, categoryId: otherCategory.id, type: "EXPENSE", amount: "70", occurredAt: new Date("2026-01-15T00:00:00.000Z") },
      { userId, accountId: mmk, categoryId: category.id, type: "EXPENSE", amount: "30", occurredAt: new Date("2099-01-15T00:00:00.000Z") },
    ] });
    const rows = await listBudgets(prisma, userId);
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get(current.id)).toMatchObject({ categoryName: "Meals", currency: "MMK" });
    expect(byId.get(current.id)?.spent.toFixed()).toBe("150");
    expect(byId.get(current.id)?.amount.toFixed()).toBe("1000");
    expect(byId.get(future.id)?.spent.toFixed()).toBe("30");
    expect(await listBudgets(prisma, randomUUID())).toHaveLength(0);
    expect((await listBudgets(prisma, userId, current.id)).map((row) => row.id)).toEqual([current.id]);
  });

  it("validates ownership, expense categories, archived categories, and idempotent creates", async () => {
    const category = await createCategory(prisma, userId, expense);
    const income = await createCategory(prisma, userId, { ...expense, name: "Salary", type: "INCOME" });
    const archived = await createCategory(prisma, userId, { ...expense, name: "Old" });
    await archiveCategory(prisma, userId, archived.id);

    await expect(createBudget(prisma, userId, { ...budget, categoryId: income.id })).rejects.toThrow("expense category");
    await expect(createBudget(prisma, userId, { ...budget, categoryId: archived.id })).rejects.toThrow("archived");
    await expect(createBudget(prisma, randomUUID(), { ...budget, categoryId: category.id })).rejects.toThrow("expense category");

    const id = randomUUID();
    await createBudget(prisma, userId, { ...budget, categoryId: category.id }, id);
    await expect(createBudget(prisma, userId, { ...budget, categoryId: category.id }, id)).rejects.toThrow();
    expect(await prisma.budget.count({ where: { userId } })).toBe(1);

    const updated = await updateBudget(prisma, userId, id, {
      categoryId: category.id, amount: "1250.50", currency: "USD", startDate: "2026-02-01", endDate: "2026-02-28",
    });
    expect(updated).toMatchObject({ currency: "USD", startDate: new Date("2026-02-01T00:00:00.000Z"), endDate: new Date("2026-02-28T00:00:00.000Z") });
    expect(updated.amount.toFixed()).toBe("1250.5");
    await expect(updateBudget(prisma, userId, id, {
      categoryId: archived.id, amount: "1250.50", currency: "USD", startDate: "2026-02-01", endDate: "2026-02-28",
    })).rejects.toThrow("archived");
    await expect(updateBudget(prisma, randomUUID(), id, { ...budget, categoryId: category.id })).rejects.toThrow("not found");

    await archiveCategory(prisma, userId, category.id);
    const retained = await updateBudget(prisma, userId, id, { ...budget, categoryId: category.id, amount: "1300" });
    expect(retained.amount.toFixed()).toBe("1300");
    expect(await deleteBudget(prisma, randomUUID(), id)).toBe(false);
    expect(await deleteBudget(prisma, userId, id)).toBe(true);
    expect(await listBudgets(prisma, userId)).toHaveLength(0);
  });

  it("returns only active expense categories except an existing archived selection", async () => {
    const active = await createCategory(prisma, userId, expense);
    const archived = await createCategory(prisma, userId, { ...expense, name: "Archived" });
    await createCategory(prisma, userId, { ...expense, name: "Income", type: "INCOME" });
    await archiveCategory(prisma, userId, archived.id);
    expect((await budgetCategoryOptions(prisma, userId)).map((option) => option.id)).toEqual([active.id]);
    expect((await budgetCategoryOptions(prisma, userId, archived.id)).map((option) => option.id).sort()).toEqual([active.id, archived.id].sort());
  });
});
