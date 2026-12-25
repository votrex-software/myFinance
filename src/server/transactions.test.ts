import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { transactionSchema } from "../lib/transactions";
import { testDatabaseUrl } from "../../tests/support/test-database";
import { archiveAccount, createAccount, deleteAccount, listAccounts, updateAccount } from "./accounts";
import { createTransaction, TransactionError, updateTransaction, voidTransaction } from "./transactions";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
let userId = "";
let usd = "";
let mmk = "";

beforeEach(async () => {
  if (await prisma.user.count() !== 0) throw new Error("The disposable test database must not contain a user.");
  userId = (await prisma.user.create({ data: { email: `${randomUUID()}@example.invalid` } })).id;
  usd = (await createAccount(prisma, userId, { name: "USD", type: "BANK", currency: "USD", openingBalance: "100" })).id;
  mmk = (await createAccount(prisma, userId, { name: "MMK", type: "CASH", currency: "MMK", openingBalance: "0" })).id;
});

afterEach(async () => {
  if (!userId) return;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`ALTER TABLE "TransactionRevision" DISABLE TRIGGER "TransactionRevision_immutable"`;
    await tx.transactionRevision.deleteMany({ where: { transaction: { userId } } });
    await tx.$executeRaw`ALTER TABLE "TransactionRevision" ENABLE TRIGGER "TransactionRevision_immutable"`;
    await tx.transaction.deleteMany({ where: { userId } });
    await tx.category.deleteMany({ where: { userId } });
    await tx.account.deleteMany({ where: { userId } });
    await tx.user.delete({ where: { id: userId } });
  });
  userId = "";
});

afterAll(async () => { await prisma.$disconnect(); });

function transfer(overrides: Record<string, string> = {}) {
  return transactionSchema.parse({
    type: "TRANSFER", accountId: usd, destinationAccountId: mmk, categoryId: "", amount: "1",
    exchangeRate: "1.5", date: "2026-01-01", description: "Exchange", notes: "", ...overrides,
  });
}

describe("transaction management", () => {
  it("preserves accounts referenced only by transaction revision snapshots", async () => {
    const replacement = await createAccount(prisma, userId, { name: "Replacement", type: "CASH", currency: "MMK", openingBalance: "0" });
    const transaction = await createTransaction(prisma, userId, transfer());
    await updateTransaction(prisma, userId, transaction.id, transaction.updatedAt.toISOString(), transfer({ destinationAccountId: replacement.id }));
    expect((await listAccounts(prisma, userId, mmk))[0].hasHistory).toBe(true);
    await expect(updateAccount(prisma, userId, mmk, { name: "MMK", type: "CASH", currency: "MMK", openingBalance: "1" })).rejects.toThrow("cannot be changed");
    expect(await deleteAccount(prisma, userId, mmk)).toBe("archived");
    expect(await prisma.transactionRevision.count({ where: { transactionId: transaction.id } })).toBe(1);
  });
  it("rounds cross-currency transfers half-up and updates both balances atomically", async () => {
    const transaction = await createTransaction(prisma, userId, transfer());
    expect(transaction.destinationAmount?.toFixed()).toBe("2");
    expect(transaction.exchangeRate?.toFixed()).toBe("1.5");
    expect(transaction.occurredAt.toISOString()).toBe("2025-12-31T17:30:00.000Z");
    const accounts = await listAccounts(prisma, userId);
    expect(accounts.find((account) => account.id === usd)?.balance.toFixed()).toBe("99");
    expect(accounts.find((account) => account.id === mmk)?.balance.toFixed()).toBe("2");

    await expect(createTransaction(prisma, userId, transfer({ exchangeRate: "0.1" }))).rejects.toThrow("converted amount");
    expect(await prisma.transaction.count({ where: { userId } })).toBe(1);
    expect((await listAccounts(prisma, userId)).find((account) => account.id === mmk)?.balance.toFixed()).toBe("2");
  });

  it("preserves exact precision for large converted amounts", async () => {
    const transaction = await createTransaction(prisma, userId, transfer({
      amount: "99999999999999999999.99", exchangeRate: "10",
    }));
    expect(transaction.destinationAmount?.toFixed()).toBe("1000000000000000000000");
    const accounts = await listAccounts(prisma, userId);
    expect(accounts.find((account) => account.id === usd)?.balance.toFixed()).toBe("-99999999999999999899.99");
    expect(accounts.find((account) => account.id === mmk)?.balance.toFixed()).toBe("1000000000000000000000");
  });

  it("does not create a duplicate when a request is submitted twice", async () => {
    const requestId = randomUUID();
    await createTransaction(prisma, userId, transfer(), requestId);
    await expect(createTransaction(prisma, userId, transfer(), requestId)).rejects.toThrow();
    expect(await prisma.transaction.count({ where: { userId } })).toBe(1);
  });

  it("keeps revisions on edits and voiding, updates balances, and rejects stale writes", async () => {
    const original = await createTransaction(prisma, userId, transfer());
    const updated = await updateTransaction(prisma, userId, original.id, original.updatedAt.toISOString(), transfer({ amount: "2", description: "Corrected" }));
    await expect(updateTransaction(prisma, userId, original.id, original.updatedAt.toISOString(), transfer())).rejects.toThrow("changed");
    expect((await listAccounts(prisma, userId)).find((account) => account.id === mmk)?.balance.toFixed()).toBe("3");
    await voidTransaction(prisma, userId, updated.id, updated.updatedAt.toISOString(), "Duplicate");
    const revisions = await prisma.transactionRevision.findMany({ where: { transactionId: updated.id }, orderBy: { createdAt: "asc" } });
    expect(revisions.map((revision) => revision.action)).toEqual(["EDIT", "VOID"]);
    expect(revisions[0].snapshot).toMatchObject({ amount: "1", description: "Exchange" });
    expect(revisions[1].snapshot).toMatchObject({ amount: "2", description: "Corrected", voidReason: "Duplicate" });
    await expect(prisma.transactionRevision.update({ where: { id: revisions[0].id }, data: { action: "VOID" } })).rejects.toThrow("immutable");
    await expect(prisma.transactionRevision.delete({ where: { id: revisions[0].id } })).rejects.toThrow("immutable");
    await expect(prisma.transaction.delete({ where: { id: updated.id } })).rejects.toThrow();
    const accounts = await listAccounts(prisma, userId);
    expect(accounts.find((account) => account.id === usd)?.balance.toFixed()).toBe("100");
    expect(accounts.find((account) => account.id === mmk)?.balance.toFixed()).toBe("0");
    expect(accounts.find((account) => account.id === mmk)?.hasHistory).toBe(true);
    await expect(voidTransaction(prisma, userId, updated.id, updated.updatedAt.toISOString(), "")).rejects.toThrow("Voided");
  });

  it("serializes concurrent edits and records exactly one revision", async () => {
    const original = await createTransaction(prisma, userId, transfer());
    const attempts = await Promise.allSettled([
      updateTransaction(prisma, userId, original.id, original.updatedAt.toISOString(), transfer({ amount: "2" })),
      updateTransaction(prisma, userId, original.id, original.updatedAt.toISOString(), transfer({ amount: "3" })),
    ]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    const rejected = attempts.find((attempt) => attempt.status === "rejected");
    expect(rejected?.reason).toBeInstanceOf(TransactionError);
    expect(rejected?.reason.message).toContain("changed");
    expect(await prisma.transactionRevision.count({ where: { transactionId: original.id } })).toBe(1);
    const current = await prisma.transaction.findUniqueOrThrow({ where: { id: original.id } });
    const balance = (await listAccounts(prisma, userId)).find((account) => account.id === mmk)?.balance.toFixed();
    expect(balance).toBe(current.amount.toFixed() === "2" ? "3" : "5");
  });

  it("enforces ownership, category types, and archived reference rules", async () => {
    const category = await prisma.category.create({ data: { userId, name: "Income", type: "INCOME" } });
    const expense = transactionSchema.parse({
      type: "EXPENSE", accountId: usd, destinationAccountId: "", categoryId: category.id, amount: "1",
      exchangeRate: "", date: "2026-01-01", description: "", notes: "",
    });
    await expect(createTransaction(prisma, userId, expense)).rejects.toThrow("matching");
    await expect(createTransaction(prisma, randomUUID(), transfer())).rejects.toThrow("accounts you own");
    const original = await createTransaction(prisma, userId, transfer());
    await archiveAccount(prisma, userId, usd);
    await expect(createTransaction(prisma, userId, transfer())).rejects.toThrow("archived source");
    await updateTransaction(prisma, userId, original.id, original.updatedAt.toISOString(), transfer({ description: "Retained" }));
  });

  it("rejects fractional MMK and preserves the original timestamp on same-date edits", async () => {
    await expect(createTransaction(prisma, userId, transfer({ accountId: mmk, destinationAccountId: usd, amount: "1.5", exchangeRate: "1" }))).rejects.toThrow("MMK precision");
    const original = await createTransaction(prisma, userId, transfer());
    const historicalTime = new Date("2026-01-01T05:30:00Z");
    await prisma.transaction.update({ where: { id: original.id }, data: { occurredAt: historicalTime } });
    const current = await prisma.transaction.findUniqueOrThrow({ where: { id: original.id } });
    const updated = await updateTransaction(prisma, userId, original.id, current.updatedAt.toISOString(), transfer());
    expect(updated.occurredAt.toISOString()).toBe(historicalTime.toISOString());
  });
});
