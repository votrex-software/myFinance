import { Prisma, type AccountType, type PrismaClient } from "../generated/prisma/client";
import type { AccountInput } from "../lib/accounts";

export class AccountError extends Error {}

type AccountRow = {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  openingBalance: Prisma.Decimal;
  balance: Prisma.Decimal;
  archivedAt: Date | null;
  hasHistory: boolean;
};

export async function listAccounts(prisma: PrismaClient, userId: string, accountId: string | null = null) {
  return prisma.$queryRaw<AccountRow[]>`
    SELECT a."id", a."name", a."type", a."currency", a."openingBalance", a."archivedAt",
      a."openingBalance" + COALESCE(SUM(
        CASE
          WHEN t."accountId" = a."id" AND t."type" = 'INCOME' THEN t."amount"
          WHEN t."accountId" = a."id" AND t."type" IN ('EXPENSE', 'TRANSFER') THEN -t."amount"
          WHEN t."destinationAccountId" = a."id" AND t."type" = 'TRANSFER' THEN t."destinationAmount"
          ELSE 0
        END
      ), 0) AS "balance",
      (EXISTS (SELECT 1 FROM "Transaction" h WHERE h."userId" = a."userId"
        AND (h."accountId" = a."id" OR h."destinationAccountId" = a."id"))
       OR EXISTS (SELECT 1 FROM "RecurringTransaction" r WHERE r."userId" = a."userId"
        AND (r."accountId" = a."id" OR r."destinationAccountId" = a."id"))) AS "hasHistory"
    FROM "Account" a
    LEFT JOIN "Transaction" t ON t."userId" = a."userId" AND t."voidedAt" IS NULL
      AND (t."accountId" = a."id" OR t."destinationAccountId" = a."id")
    WHERE a."userId" = ${userId}::uuid AND (${accountId}::uuid IS NULL OR a."id" = ${accountId}::uuid)
    GROUP BY a."id"
    ORDER BY a."archivedAt" NULLS FIRST, a."name", a."id"
  `;
}

export async function accountHistory(prisma: PrismaClient, userId: string, accountId: string) {
  return prisma.transaction.findMany({
    where: { userId, OR: [{ accountId }, { destinationAccountId: accountId }] },
    include: {
      account: { select: { name: true } },
      destinationAccount: { select: { name: true } },
      category: { select: { name: true } },
    },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
  });
}

export async function createAccount(prisma: PrismaClient, userId: string, input: AccountInput) {
  return prisma.account.create({ data: { ...input, userId } });
}

export async function updateAccount(prisma: PrismaClient, userId: string, id: string, input: AccountInput) {
  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Account" WHERE "id" = ${id}::uuid AND "userId" = ${userId}::uuid FOR UPDATE
    `;
    if (!locked.length) throw new AccountError("Account not found.");
    const current = await tx.account.findFirstOrThrow({ where: { id, userId } });
    const financialChange = current.currency !== input.currency
      || !current.openingBalance.equals(new Prisma.Decimal(input.openingBalance));
    if (financialChange) {
      const [transactions, recurring] = await Promise.all([
        tx.transaction.count({ where: { userId, OR: [{ accountId: id }, { destinationAccountId: id }] } }),
        tx.recurringTransaction.count({ where: { userId, OR: [{ accountId: id }, { destinationAccountId: id }] } }),
      ]);
      if (transactions || recurring) throw new AccountError("Currency and opening balance cannot be changed after this account is referenced by transactions.");
    }
    await tx.account.update({ where: { id }, data: input });
  });
}

export async function archiveAccount(prisma: PrismaClient, userId: string, id: string) {
  const result = await prisma.account.updateMany({
    where: { id, userId, archivedAt: null },
    data: { archivedAt: new Date() },
  });
  if (!result.count) throw new AccountError("Account not found or already archived.");
}
