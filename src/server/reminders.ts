import { Prisma, type PrismaClient, type Reminder, type ReminderStatus } from "../generated/prisma/client";
import { databaseDate, dateValue } from "../lib/debts";
import { reminderSchema, type ReminderInput } from "../lib/reminders";
import { yangonDate } from "../lib/transactions";

export class ReminderError extends Error {}

type LockedDebt = { dueDate: Date | null; archivedAt: Date | null; outstanding: boolean; supported: boolean };
export type ReminderRow = Reminder & { debtTitle: string; contactName: string; dueDate: Date | null; outstanding: boolean };
type ReminderView = "all" | "upcoming" | "overdue" | "history";

async function lockDebt(tx: Prisma.TransactionClient, userId: string, debtId: string): Promise<LockedDebt> {
  const [debt] = await tx.$queryRaw<Omit<LockedDebt, "outstanding">[]>`
    SELECT d."dueDate", d."archivedAt",
      (d."interestType" = 'NONE' AND d."interestRate" IS NULL) AS supported
    FROM "Debt" d WHERE d."id" = ${debtId}::uuid AND d."userId" = ${userId}::uuid FOR UPDATE OF d
  `;
  if (!debt) throw new ReminderError("Debt not found.");
  if (!debt.supported) throw new ReminderError("This debt's interest configuration is not supported.");
  // Read payments after acquiring the lock so a waited-on payment is visible.
  const [balance] = await tx.$queryRaw<{ outstanding: boolean }[]>`
    SELECT d."principalAmount" > COALESCE(SUM(p."amount"), 0) AS outstanding
    FROM "Debt" d LEFT JOIN "DebtPayment" p ON p."debtId" = d."id"
      AND p."userId" = d."userId" AND p."voidedAt" IS NULL
    WHERE d."id" = ${debtId}::uuid AND d."userId" = ${userId}::uuid GROUP BY d."id"
  `;
  if (!balance) throw new Error("Debt disappeared while checking reminders.");
  return { ...debt, outstanding: balance.outstanding };
}

function validate(input: ReminderInput, debt: LockedDebt) {
  const result = reminderSchema.safeParse(input);
  if (!result.success) throw new ReminderError(result.error.issues[0]?.message ?? "Invalid reminder.");
  if (!debt.outstanding) throw new ReminderError("Cannot schedule reminders for a paid debt.");
  if (debt.archivedAt) throw new ReminderError("Cannot create or edit reminders for an archived debt.");
  const { reminderDate, reminderType } = result.data;
  const due = debt.dueDate ? dateValue(debt.dueDate) : null;
  if (reminderType !== "CUSTOM" && !due) throw new ReminderError("Set a due date for this reminder type.");
  if (due && ((reminderType === "BEFORE_DUE_DATE" && reminderDate >= due)
    || (reminderType === "ON_DUE_DATE" && reminderDate !== due)
    || (reminderType === "OVERDUE" && reminderDate <= due))) {
    throw new ReminderError("The reminder date does not match the selected due-date type.");
  }
  return result.data;
}

export async function listReminders(prisma: PrismaClient, userId: string, options: { view?: ReminderView; debtId?: string; now?: Date } = {}) {
  const view = options.view ?? "all";
  const today = yangonDate(options.now ?? new Date());
  return prisma.$queryRaw<ReminderRow[]>`
    SELECT r.*, d."title" AS "debtTitle", c."name" AS "contactName", d."dueDate",
      d."principalAmount" > COALESCE(p.paid, 0) AS outstanding
    FROM "Reminder" r
    JOIN "Debt" d ON d."id" = r."debtId" AND d."userId" = r."userId"
    JOIN "Contact" c ON c."id" = d."contactId" AND c."userId" = d."userId"
    LEFT JOIN (SELECT "debtId", "userId", SUM("amount") AS paid FROM "DebtPayment"
      WHERE "userId" = ${userId}::uuid AND "voidedAt" IS NULL GROUP BY "debtId", "userId") p
      ON p."debtId" = d."id" AND p."userId" = d."userId"
    WHERE r."userId" = ${userId}::uuid AND (${options.debtId ?? null}::uuid IS NULL OR r."debtId" = ${options.debtId ?? null}::uuid)
      AND (${view}::text = 'all'
        OR (${view}::text = 'history' AND r."status" <> 'PENDING')
        OR (${view}::text = 'upcoming' AND r."status" = 'PENDING' AND d."principalAmount" > COALESCE(p.paid, 0) AND r."reminderDate" >= ${today}::date)
        OR (${view}::text = 'overdue' AND r."status" = 'PENDING' AND d."principalAmount" > COALESCE(p.paid, 0) AND r."reminderDate" < ${today}::date))
    ORDER BY r."reminderDate" ASC, r."createdAt" DESC, r."id"
  `;
}

export async function getReminder(prisma: PrismaClient, userId: string, id: string) {
  return prisma.reminder.findFirst({ where: { id, userId }, include: { debt: { select: { title: true, dueDate: true, archivedAt: true } } } });
}

export async function createReminder(prisma: PrismaClient, userId: string, debtId: string, input: ReminderInput, id?: string) {
  return prisma.$transaction(async (tx) => {
    const debt = await lockDebt(tx, userId, debtId);
    const data = validate(input, debt);
    return tx.reminder.create({ data: { ...(id ? { id } : {}), userId, debtId, ...data, reminderDate: databaseDate(data.reminderDate) } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

async function lockReminder(tx: Prisma.TransactionClient, userId: string, debtId: string, id: string, version: string) {
  const debt = await lockDebt(tx, userId, debtId);
  const reminder = await tx.reminder.findFirst({ where: { id, debtId, userId } });
  if (!reminder) throw new ReminderError("Reminder not found.");
  if (reminder.status !== "PENDING") throw new ReminderError("Only pending reminders can be changed.");
  if (reminder.updatedAt.toISOString() !== version) throw new ReminderError("This reminder changed. Reload it before trying again.");
  return { debt, reminder };
}

export async function updateReminder(prisma: PrismaClient, userId: string, debtId: string, id: string, version: string, input: ReminderInput) {
  await prisma.$transaction(async (tx) => {
    const { debt, reminder } = await lockReminder(tx, userId, debtId, id, version);
    const data = validate(input, debt);
    await tx.reminder.update({ where: { id }, data: { ...data, reminderDate: databaseDate(data.reminderDate), updatedAt: new Date(Math.max(Date.now(), reminder.updatedAt.getTime() + 1)) } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function finishReminder(prisma: PrismaClient, userId: string, debtId: string, id: string, version: string, status: Extract<ReminderStatus, "COMPLETED" | "CANCELLED">) {
  await prisma.$transaction(async (tx) => {
    const { debt, reminder } = await lockReminder(tx, userId, debtId, id, version);
    if (status === "COMPLETED" && !debt.outstanding) throw new ReminderError("Cannot complete a reminder for a paid debt.");
    const now = new Date(Math.max(Date.now(), reminder.updatedAt.getTime() + 1));
    await tx.reminder.update({ where: { id }, data: {
      status, updatedAt: now, completedAt: status === "COMPLETED" ? now : null,
      cancellationReason: status === "CANCELLED" ? "Cancelled by user" : null,
    } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function cancelDueDateReminders(tx: Prisma.TransactionClient, userId: string, debtId: string) {
  await tx.reminder.updateMany({
    where: { userId, debtId, status: "PENDING", reminderType: { not: "CUSTOM" } },
    data: { status: "CANCELLED", cancellationReason: "Due date changed" },
  });
}

export async function cancelRemindersIfPaid(tx: Prisma.TransactionClient, userId: string, debtId: string) {
  const [balance] = await tx.$queryRaw<{ paid: boolean }[]>`
    SELECT d."principalAmount" = COALESCE(SUM(p."amount"), 0) AS paid
    FROM "Debt" d LEFT JOIN "DebtPayment" p ON p."debtId" = d."id" AND p."userId" = d."userId" AND p."voidedAt" IS NULL
    WHERE d."id" = ${debtId}::uuid AND d."userId" = ${userId}::uuid GROUP BY d."id"
  `;
  if (!balance) throw new Error("Debt disappeared while updating reminders.");
  if (balance.paid) await tx.reminder.updateMany({
    where: { userId, debtId, status: "PENDING" },
    data: { status: "CANCELLED", cancellationReason: "Debt paid" },
  });
}
