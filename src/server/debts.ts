import { Prisma, type Debt, type PrismaClient } from "../generated/prisma/client";
import { databaseDate, debtCreateSchema, debtEditSchema, debtStatus, type DebtCreateInput, type DebtEditInput, type DebtStatus } from "../lib/debts";
import { cancelDueDateReminders } from "./reminders";

export class DebtError extends Error {}

type DebtRow = Debt & { contactName: string; totalPaid: Prisma.Decimal; remaining: Prisma.Decimal; progress: Prisma.Decimal };
type DebtFilters = {
  id?: string; contactId?: string; type?: "RECEIVABLE" | "PAYABLE"; status?: DebtStatus;
  currency?: string; startFrom?: string; startTo?: string; paymentFrom?: string; paymentTo?: string;
  hasPeriodPayment?: boolean; outstanding?: boolean;
};

async function debtRows(prisma: Prisma.TransactionClient, userId: string, filters: DebtFilters) {
  const rows = await prisma.$queryRaw<DebtRow[]>`
    SELECT d.*, c."name" AS "contactName",
      COALESCE(p."paid", 0)::numeric AS "totalPaid",
      (d."principalAmount" - COALESCE(p."paid", 0))::numeric AS "remaining",
      CASE WHEN COALESCE(p."paid", 0) = d."principalAmount" THEN 100::numeric
        ELSE LEAST(99.99::numeric, TRUNC(COALESCE(p."paid", 0) * 100 / d."principalAmount", 2)) END AS "progress"
    FROM "Debt" d
    JOIN "Contact" c ON c."id" = d."contactId" AND c."userId" = d."userId"
    LEFT JOIN (
      SELECT "debtId", "userId", SUM("amount") AS "paid"
      FROM "DebtPayment" WHERE "userId" = ${userId}::uuid AND "voidedAt" IS NULL GROUP BY "debtId", "userId"
    ) p ON p."debtId" = d."id" AND p."userId" = d."userId"
    WHERE d."userId" = ${userId}::uuid
      AND (${filters.id ?? null}::uuid IS NULL OR d."id" = ${filters.id ?? null}::uuid)
      AND (${filters.contactId ?? null}::uuid IS NULL OR d."contactId" = ${filters.contactId ?? null}::uuid)
      AND (${filters.type ?? null}::"DebtType" IS NULL OR d."debtType" = ${filters.type ?? null}::"DebtType")
      AND (${filters.currency ?? null}::text IS NULL OR d."currency" = ${filters.currency ?? null}::text)
      AND (${filters.startFrom ?? null}::date IS NULL OR d."startDate" >= ${filters.startFrom ?? null}::date)
      AND (${filters.startTo ?? null}::date IS NULL OR d."startDate" <= ${filters.startTo ?? null}::date)
      AND (${filters.outstanding ?? false}::boolean = false OR d."principalAmount" - COALESCE(p."paid", 0) > 0)
      AND (${filters.hasPeriodPayment ?? false}::boolean = false OR EXISTS (
        SELECT 1 FROM "DebtPayment" f WHERE f."debtId" = d."id" AND f."userId" = d."userId" AND f."voidedAt" IS NULL
          AND (${filters.paymentFrom ?? null}::date IS NULL OR f."paymentDate" >= ${filters.paymentFrom ?? null}::date)
          AND (${filters.paymentTo ?? null}::date IS NULL OR f."paymentDate" <= ${filters.paymentTo ?? null}::date)
      ))
    ORDER BY d."archivedAt" NULLS FIRST, d."createdAt" DESC, d."id"
  `;
  const now = new Date();
  return rows.map(({ contactName, ...debt }) => {
    if (debt.interestType !== "NONE" || debt.interestRate !== null) throw new Error("Unsupported debt interest configuration.");
    if (debt.remaining.isNegative() || debt.totalPaid.isNegative()) throw new Error("Invalid debt payment balance.");
    const hasPayment = !debt.totalPaid.isZero();
    const isPaid = debt.remaining.isZero();
    return {
      ...debt, contact: { name: contactName }, hasPayment, isPaid,
      status: debtStatus(debt.dueDate, hasPayment, isPaid, now),
    };
  });
}

export async function listDebts(prisma: PrismaClient, userId: string, filters: DebtFilters = {}) {
  const debts = await debtRows(prisma, userId, filters);
  return debts.filter((debt) => !filters.status || debt.status === filters.status);
}

export async function getDebt(prisma: Prisma.TransactionClient, userId: string, id: string) {
  return (await debtRows(prisma, userId, { id }))[0] ?? null;
}

export async function createDebt(prisma: PrismaClient, userId: string, input: DebtCreateInput, id?: string) {
  const parsed = debtCreateSchema.safeParse(input);
  if (!parsed.success) throw new DebtError(parsed.error.issues[0]?.message ?? "Invalid debt.");
  const data = parsed.data;
  return prisma.$transaction(async (tx) => {
    const contacts = await tx.$queryRaw<{ id: string; archivedAt: Date | null }[]>`
      SELECT "id", "archivedAt" FROM "Contact" WHERE "id" = ${data.contactId}::uuid AND "userId" = ${userId}::uuid FOR UPDATE
    `;
    if (!contacts.length || contacts[0].archivedAt) throw new DebtError("Select an active contact you own.");
    return tx.debt.create({ data: {
      ...(id ? { id } : {}), userId, contactId: data.contactId, debtType: data.debtType,
      title: data.title, principalAmount: data.principalAmount, currency: data.currency,
      startDate: databaseDate(data.startDate), dueDate: data.dueDate ? databaseDate(data.dueDate) : null,
      notes: data.notes || null,
    } });
  });
}

export async function updateDebt(prisma: PrismaClient, userId: string, id: string, expectedUpdatedAt: string, input: DebtEditInput) {
  const parsed = debtEditSchema.safeParse(input);
  if (!parsed.success) throw new DebtError(parsed.error.issues[0]?.message ?? "Invalid debt.");
  await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Debt" WHERE "id" = ${id}::uuid AND "userId" = ${userId}::uuid FOR UPDATE
    `;
    if (!rows.length) throw new DebtError("Debt not found.");
    const debt = await tx.debt.findFirstOrThrow({ where: { id, userId } });
    if (debt.updatedAt.toISOString() !== expectedUpdatedAt) throw new DebtError("This debt changed. Reload it before trying again.");
    const data = parsed.data;
    if ((debt.dueDate ? debt.dueDate.toISOString().slice(0, 10) : "") !== data.dueDate) {
      await cancelDueDateReminders(tx, userId, id);
    }
    await tx.debt.update({ where: { id }, data: {
      title: data.title, startDate: databaseDate(data.startDate),
      dueDate: data.dueDate ? databaseDate(data.dueDate) : null, notes: data.notes || null,
      updatedAt: new Date(Math.max(Date.now(), debt.updatedAt.getTime() + 1)),
    } });
  });
}

export async function archiveDebt(prisma: PrismaClient, userId: string, id: string) {
  const result = await prisma.debt.updateMany({ where: { id, userId, archivedAt: null }, data: { archivedAt: new Date() } });
  if (!result.count) throw new DebtError("Debt not found or already archived.");
}

export async function deleteDebt(prisma: PrismaClient, userId: string, id: string) {
  return prisma.$transaction(async (tx) => {
    const [debt] = await tx.$queryRaw<{ archivedAt: Date | null }[]>`
      SELECT "archivedAt" FROM "Debt" WHERE "id" = ${id}::uuid AND "userId" = ${userId}::uuid FOR UPDATE
    `;
    if (!debt) throw new DebtError("Debt not found.");
    const [payments, reminders] = await Promise.all([
      tx.debtPayment.count({ where: { debtId: id, userId } }),
      tx.reminder.count({ where: { debtId: id, userId } }),
    ]);
    if (payments || reminders) {
      if (debt.archivedAt) throw new DebtError("This debt has payment or reminder history and is already archived.");
      await tx.debt.update({ where: { id }, data: { archivedAt: new Date() } });
      return "archived" as const;
    }
    await tx.debt.delete({ where: { id } });
    return "deleted" as const;
  });
}
