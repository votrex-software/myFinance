import { Prisma, type Debt, type PrismaClient } from "../generated/prisma/client";
import { databaseDate, debtCreateSchema, debtEditSchema, debtStatus, type DebtCreateInput, type DebtEditInput, type DebtStatus } from "../lib/debts";

export class DebtError extends Error {}

type DebtRow = Debt & { contactName: string; totalPaid: Prisma.Decimal; remaining: Prisma.Decimal; progress: Prisma.Decimal };

async function debtRows(prisma: PrismaClient, userId: string, filters: { id?: string; contactId?: string; type?: "RECEIVABLE" | "PAYABLE" }) {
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

export async function listDebts(prisma: PrismaClient, userId: string, filters: { contactId?: string; type?: "RECEIVABLE" | "PAYABLE"; status?: DebtStatus } = {}) {
  const debts = await debtRows(prisma, userId, filters);
  return debts.filter((debt) => !filters.status || debt.status === filters.status);
}

export async function getDebt(prisma: PrismaClient, userId: string, id: string) {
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
