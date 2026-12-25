import type { PrismaClient } from "../generated/prisma/client";
import { databaseDate, debtCreateSchema, debtEditSchema, debtStatus, type DebtCreateInput, type DebtEditInput, type DebtStatus } from "../lib/debts";

export class DebtError extends Error {}

export async function listDebts(prisma: PrismaClient, userId: string, filters: { contactId?: string; type?: "RECEIVABLE" | "PAYABLE"; status?: DebtStatus } = {}) {
  const debts = await prisma.debt.findMany({
    where: { userId, ...(filters.contactId ? { contactId: filters.contactId } : {}), ...(filters.type ? { debtType: filters.type } : {}) },
    include: { contact: { select: { name: true } } },
    orderBy: [{ archivedAt: "asc" }, { createdAt: "desc" }, { id: "asc" }],
  });
  const now = new Date();
  return debts.map((debt) => ({ ...debt, status: debtStatus(debt.dueDate, now) }))
    .filter((debt) => !filters.status || debt.status === filters.status);
}

export async function getDebt(prisma: PrismaClient, userId: string, id: string) {
  const debt = await prisma.debt.findFirst({ where: { id, userId }, include: { contact: { select: { name: true } } } });
  return debt ? { ...debt, status: debtStatus(debt.dueDate) } : null;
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
