import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { testDatabaseUrl } from "../../tests/support/test-database";
import { accountHistory, archiveAccount, createAccount, deleteAccount, listAccounts, updateAccount } from "./accounts";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
let userId: string;

beforeEach(async () => {
  if (await prisma.user.count() !== 0) throw new Error("The disposable test database must not contain a user.");
  const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.invalid` } });
  userId = user.id;
});

afterEach(async () => {
  if (!userId) return;
  await prisma.transaction.deleteMany({ where: { userId } });
  await prisma.recurringTransaction.deleteMany({ where: { userId } });
  await prisma.account.deleteMany({ where: { userId } });
  await prisma.user.delete({ where: { id: userId } });
  userId = "";
});

afterAll(async () => {
  await prisma.$disconnect();
});

const input = { name: "Wallet", type: "CASH" as const, currency: "MMK", openingBalance: "123456789012345678901234" };

describe("account management", () => {
  it("calculates precise balances for income, expenses and both sides of transfers, including future dates", async () => {
    const source = await createAccount(prisma, userId, input);
    const destination = await createAccount(prisma, userId, { ...input, name: "Bank", type: "BANK", openingBalance: "10" });
    await prisma.transaction.createMany({ data: [
      { userId, accountId: source.id, type: "INCOME", amount: "100", occurredAt: new Date("2099-01-01T00:00:00Z") },
      { userId, accountId: source.id, type: "EXPENSE", amount: "20", occurredAt: new Date("2026-01-01T00:00:00Z") },
      { userId, accountId: source.id, destinationAccountId: destination.id, destinationCurrency: "MMK", destinationAmount: "30", exchangeRate: "1", type: "TRANSFER", amount: "30", occurredAt: new Date("2026-01-02T00:00:00Z") },
    ] });
    const accounts = await listAccounts(prisma, userId);
    expect(accounts.find((account) => account.id === source.id)?.balance.toFixed()).toBe("123456789012345678901284");
    expect(accounts.find((account) => account.id === destination.id)?.balance.toFixed()).toBe("40");
    expect((await accountHistory(prisma, userId, destination.id))).toHaveLength(1);
    expect((await accountHistory(prisma, userId, source.id))).toHaveLength(3);

    await archiveAccount(prisma, userId, source.id);
    const [archived] = await listAccounts(prisma, userId, source.id);
    expect(archived.archivedAt).not.toBeNull();
    expect(archived.balance.toFixed()).toBe("123456789012345678901284");
    expect(await accountHistory(prisma, userId, source.id)).toHaveLength(3);
  });

  it("allows financial corrections before references and locks them afterwards", async () => {
    const account = await createAccount(prisma, userId, input);
    const updated = { ...input, name: "Updated", currency: "USD", openingBalance: "-5.25" };
    await updateAccount(prisma, userId, account.id, updated);
    await prisma.transaction.create({ data: {
      userId, accountId: account.id, type: "INCOME", amount: "1.25", currency: "USD", occurredAt: new Date(),
    } });
    await expect(updateAccount(prisma, userId, account.id, { ...updated, openingBalance: "0" })).rejects.toThrow("cannot be changed");
    await expect(updateAccount(prisma, userId, account.id, { ...updated, currency: "MMK", openingBalance: "-5" })).rejects.toThrow("cannot be changed");
    await updateAccount(prisma, userId, account.id, { ...updated, name: "Renamed" });
    const [result] = await listAccounts(prisma, userId, account.id);
    expect(result.name).toBe("Renamed");
    expect(result.balance.toFixed()).toBe("-4");
    expect(result.hasHistory).toBe(true);
  });

  it("locks a destination referenced by a recurring transfer", async () => {
    const source = await createAccount(prisma, userId, input);
    const destination = await createAccount(prisma, userId, { ...input, name: "Destination" });
    await prisma.recurringTransaction.create({ data: {
      userId, accountId: source.id, destinationAccountId: destination.id, type: "TRANSFER", amount: "1",
      frequency: "MONTHLY", nextRunAt: new Date(),
    } });
    await expect(updateAccount(prisma, userId, destination.id, { ...input, openingBalance: "0" })).rejects.toThrow("cannot be changed");
    expect((await listAccounts(prisma, userId, destination.id))[0].hasHistory).toBe(true);
  });

  it("does not read or modify accounts for another user", async () => {
    const account = await createAccount(prisma, userId, input);
    const stranger = randomUUID();
    expect(await listAccounts(prisma, stranger)).toHaveLength(0);
    expect(await accountHistory(prisma, stranger, account.id)).toHaveLength(0);
    await expect(updateAccount(prisma, stranger, account.id, input)).rejects.toThrow("Account not found");
    await expect(archiveAccount(prisma, stranger, account.id)).rejects.toThrow("Account not found");
    expect((await listAccounts(prisma, userId, account.id))[0].archivedAt).toBeNull();
  });

  it("deletes unreferenced accounts, archives referenced ones, and enforces ownership", async () => {
    const empty = await createAccount(prisma, userId, input);
    await expect(deleteAccount(prisma, randomUUID(), empty.id)).rejects.toThrow("not found");
    expect(await deleteAccount(prisma, userId, empty.id)).toBe("deleted");
    expect(await prisma.account.findUnique({ where: { id: empty.id } })).toBeNull();
    const used = await createAccount(prisma, userId, input);
    await prisma.transaction.create({ data: { userId, accountId: used.id, type: "INCOME", amount: "1", occurredAt: new Date(), voidedAt: new Date() } });
    expect(await deleteAccount(prisma, userId, used.id)).toBe("archived");
    expect((await listAccounts(prisma, userId, used.id))[0].archivedAt).not.toBeNull();
    expect(await prisma.transaction.count({ where: { accountId: used.id } })).toBe(1);
    await expect(deleteAccount(prisma, userId, used.id)).rejects.toThrow("already archived");
  });

  it.each(["0.5", "NaN", "Infinity", "-Infinity", "1000000000000000000000000"])(
    "rejects invalid MMK opening balance %s at the database boundary",
    async (amount) => {
      await expect(prisma.$executeRaw`
        INSERT INTO "Account" ("id", "userId", "name", "openingBalance", "updatedAt")
        VALUES (${randomUUID()}::uuid, ${userId}::uuid, 'Invalid', ${amount}::numeric, now())
      `).rejects.toThrow();
    },
  );
});
