import { Prisma, type PrismaClient } from "../generated/prisma/client";
import { currencyPrecision } from "../lib/accounts";
import { transactionSchema, validMoney, validRate, yangonDate, yangonDateBoundary, type TransactionInput } from "../lib/transactions";

export class TransactionError extends Error {}

type ExistingTransaction = NonNullable<Awaited<ReturnType<PrismaClient["transaction"]["findFirst"]>>>;

function validateInput(input: TransactionInput): TransactionInput {
  const result = transactionSchema.safeParse(input);
  if (!result.success) throw new TransactionError(result.error.issues[0]?.message ?? "Invalid transaction.");
  return result.data;
}

function snapshot(transaction: ExistingTransaction): Prisma.InputJsonObject {
  return {
    type: transaction.type,
    accountId: transaction.accountId,
    destinationAccountId: transaction.destinationAccountId,
    categoryId: transaction.categoryId,
    amount: transaction.amount.toFixed(),
    currency: transaction.currency,
    destinationAmount: transaction.destinationAmount?.toFixed() ?? null,
    destinationCurrency: transaction.destinationCurrency,
    exchangeRate: transaction.exchangeRate?.toFixed() ?? null,
    occurredAt: transaction.occurredAt.toISOString(),
    description: transaction.description,
    notes: transaction.notes,
    voidedAt: transaction.voidedAt?.toISOString() ?? null,
    updatedAt: transaction.updatedAt.toISOString(),
  };
}

async function lockTransaction(tx: Prisma.TransactionClient, userId: string, id: string, expectedUpdatedAt: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Transaction" WHERE "id" = ${id}::uuid AND "userId" = ${userId}::uuid FOR UPDATE
  `;
  if (!rows.length) throw new TransactionError("Transaction not found.");
  const transaction = await tx.transaction.findFirstOrThrow({ where: { id, userId } });
  if (transaction.voidedAt) throw new TransactionError("Voided transactions cannot be changed.");
  if (transaction.updatedAt.toISOString() !== expectedUpdatedAt) {
    throw new TransactionError("This transaction changed. Reload it before trying again.");
  }
  return transaction;
}

async function prepare(
  tx: Prisma.TransactionClient,
  userId: string,
  input: TransactionInput,
  previous?: ExistingTransaction,
) {
  const ids = [input.accountId, ...(input.destinationAccountId ? [input.destinationAccountId] : [])];
  const accounts = await tx.$queryRaw<{ id: string; currency: string; archivedAt: Date | null }[]>`
    SELECT "id", "currency", "archivedAt" FROM "Account"
    WHERE "userId" = ${userId}::uuid AND "id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
    ORDER BY "id" FOR UPDATE
  `;
  const source = accounts.find((account) => account.id === input.accountId);
  const destination = accounts.find((account) => account.id === input.destinationAccountId);
  if (!source || (input.destinationAccountId && !destination)) throw new TransactionError("Select accounts you own.");
  if (source.archivedAt && source.id !== previous?.accountId) throw new TransactionError("Cannot add an archived source account.");
  if (destination?.archivedAt && destination.id !== previous?.destinationAccountId) {
    throw new TransactionError("Cannot add an archived destination account.");
  }
  if (!validMoney(input.amount, source.currency)) throw new TransactionError(`Enter a positive amount with valid ${source.currency} precision.`);

  if (input.categoryId) {
    const categories = await tx.$queryRaw<{ id: string; type: string; archivedAt: Date | null }[]>`
      SELECT "id", "type", "archivedAt" FROM "Category"
      WHERE "id" = ${input.categoryId}::uuid AND "userId" = ${userId}::uuid FOR UPDATE
    `;
    const category = categories[0];
    if (!category || category.type !== input.type) throw new TransactionError("Select a category matching the transaction type.");
    if (category.archivedAt && category.id !== previous?.categoryId) throw new TransactionError("Cannot add an archived category.");
  }

  let destinationAmount: string | null = null;
  let destinationCurrency: string | null = null;
  let exchangeRate: string | null = null;
  if (input.type === "TRANSFER") {
    if (!destination || destination.id === source.id) throw new TransactionError("Choose a different destination account.");
    destinationCurrency = destination.currency;
    if (source.currency === destination.currency) {
      if (input.exchangeRate && (!validRate(input.exchangeRate) || !new Prisma.Decimal(input.exchangeRate).equals(1))) {
        throw new TransactionError("Same-currency transfers must use an exchange rate of 1.");
      }
      exchangeRate = "1";
      destinationAmount = input.amount;
    } else {
      if (!validRate(input.exchangeRate)) throw new TransactionError("Enter a positive exchange rate.");
      const precision = currencyPrecision(destination.currency);
      if (precision === undefined) throw new TransactionError("Destination currency is not supported.");
      const result = await tx.$queryRaw<{ amount: string }[]>`
        SELECT ROUND(${input.amount}::numeric * ${input.exchangeRate}::numeric, ${precision}::integer)::text AS amount
      `;
      destinationAmount = result[0].amount;
      if (!validMoney(destinationAmount, destination.currency)) {
        throw new TransactionError("The converted amount is zero or exceeds the supported amount.");
      }
      exchangeRate = input.exchangeRate;
    }
  }

  let occurredAt: Date;
  try {
    occurredAt = previous && yangonDate(previous.occurredAt) === input.date
      ? previous.occurredAt : yangonDateBoundary(input.date);
  } catch {
    throw new TransactionError("Enter a valid date in Asia/Yangon.");
  }
  return {
    type: input.type,
    accountId: source.id,
    currency: source.currency,
    amount: input.amount,
    destinationAccountId: destination?.id ?? null,
    destinationCurrency,
    destinationAmount,
    exchangeRate,
    categoryId: input.categoryId || null,
    occurredAt,
    description: input.description || null,
    notes: input.notes || null,
  };
}

export async function createTransaction(prisma: PrismaClient, userId: string, input: TransactionInput, id?: string) {
  const validated = validateInput(input);
  return prisma.$transaction(async (tx) => {
    const data = await prepare(tx, userId, validated);
    return tx.transaction.create({ data: { ...data, userId, ...(id ? { id } : {}) } });
  });
}

export async function updateTransaction(prisma: PrismaClient, userId: string, id: string, expectedUpdatedAt: string, input: TransactionInput) {
  const validated = validateInput(input);
  return prisma.$transaction(async (tx) => {
    const previous = await lockTransaction(tx, userId, id, expectedUpdatedAt);
    const data = await prepare(tx, userId, validated, previous);
    await tx.transactionRevision.create({ data: { transactionId: id, categoryId: previous.categoryId, action: "EDIT", snapshot: snapshot(previous) } });
    const updatedAt = new Date(Math.max(Date.now(), previous.updatedAt.getTime() + 1));
    return tx.transaction.update({ where: { id }, data: { ...data, updatedAt } });
  });
}

export async function voidTransaction(prisma: PrismaClient, userId: string, id: string, expectedUpdatedAt: string, reason: string) {
  const trimmedReason = reason.trim();
  if (trimmedReason.length > 500) throw new TransactionError("Reason must be at most 500 characters.");
  return prisma.$transaction(async (tx) => {
    const previous = await lockTransaction(tx, userId, id, expectedUpdatedAt);
    await tx.transactionRevision.create({
      data: { transactionId: id, categoryId: previous.categoryId, action: "VOID", snapshot: { ...snapshot(previous), voidReason: trimmedReason || null } },
    });
    const updatedAt = new Date(Math.max(Date.now(), previous.updatedAt.getTime() + 1));
    return tx.transaction.update({ where: { id }, data: { voidedAt: new Date(), updatedAt } });
  });
}
