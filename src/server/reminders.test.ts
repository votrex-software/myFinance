import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { testDatabaseUrl } from "../../tests/support/test-database";
import { createContact } from "./contacts";
import { createDebt, deleteDebt, getDebt, updateDebt } from "./debts";
import { createPayment, updatePayment, voidPayment } from "./payments";
import { cancelRemindersIfPaid, createReminder, finishReminder, getReminder, listReminders, updateReminder } from "./reminders";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
let userId = "", debtId = "";
const custom = { reminderType: "CUSTOM" as const, reminderDate: "2026-07-01", message: "Call" };
const payment = { amount: "100", paymentDate: "2099-01-01", paymentMethod: "CASH" as const, transactionId: "", referenceNumber: "", notes: "" };

beforeEach(async () => {
  if (await prisma.user.count()) throw new Error("The disposable test database must not contain a user.");
  userId = (await prisma.user.create({ data: { email: `${randomUUID()}@example.invalid` } })).id;
  const contact = await createContact(prisma, userId, { name: "Reminder contact", contactType: "PERSONAL", phoneNumber: "", email: "", address: "", notes: "" });
  debtId = (await createDebt(prisma, userId, { contactId: contact.id, debtType: "RECEIVABLE", title: "Reminder debt", principalAmount: "100", currency: "MMK", startDate: "2026-01-01", dueDate: "2026-07-05", notes: "" })).id;
});

afterEach(async () => {
  if (!userId) return;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`ALTER TABLE "Reminder" DISABLE TRIGGER "Reminder_protect_history"`;
    await tx.reminder.deleteMany({ where: { userId } });
    await tx.$executeRaw`ALTER TABLE "Reminder" ENABLE TRIGGER "Reminder_protect_history"`;
    await tx.$executeRaw`ALTER TABLE "DebtPaymentRevision" DISABLE TRIGGER "DebtPaymentRevision_immutable"`;
    await tx.debtPaymentRevision.deleteMany({ where: { payment: { userId } } });
    await tx.$executeRaw`ALTER TABLE "DebtPaymentRevision" ENABLE TRIGGER "DebtPaymentRevision_immutable"`;
    await tx.$executeRaw`ALTER TABLE "DebtPayment" DISABLE TRIGGER "DebtPayment_protect_history"`;
    await tx.debtPayment.deleteMany({ where: { userId } });
    await tx.$executeRaw`ALTER TABLE "DebtPayment" ENABLE TRIGGER "DebtPayment_protect_history"`;
    await tx.$executeRaw`ALTER TABLE "Debt" DISABLE TRIGGER "Debt_protect_history"`;
    await tx.debt.deleteMany({ where: { userId } });
    await tx.$executeRaw`ALTER TABLE "Debt" ENABLE TRIGGER "Debt_protect_history"`;
    await tx.contact.deleteMany({ where: { userId } });
    await tx.user.delete({ where: { id: userId } });
  });
  userId = "";
});
afterAll(async () => { await prisma.$disconnect(); });

describe("reminder management", () => {
  it("validates due-date types, duplicates, ownership, edits and cancellation", async () => {
    const first = await createReminder(prisma, userId, debtId, custom);
    await expect(createReminder(prisma, userId, debtId, custom)).rejects.toThrow();
    await expect(createReminder(prisma, userId, debtId, { ...custom, reminderType: "ON_DUE_DATE" })).rejects.toThrow("does not match");
    await expect(createReminder(prisma, userId, debtId, { ...custom, reminderType: "BEFORE_DUE_DATE", reminderDate: "2026-07-05" })).rejects.toThrow("does not match");
    await expect(createReminder(prisma, userId, debtId, { ...custom, message: "" })).rejects.toThrow("message");
    const stranger = randomUUID();
    expect(await getReminder(prisma, stranger, first.id)).toBeNull();
    expect(await listReminders(prisma, stranger)).toEqual([]);
    await expect(createReminder(prisma, stranger, debtId, custom)).rejects.toThrow("not found");
    await expect(updateReminder(prisma, stranger, debtId, first.id, first.updatedAt.toISOString(), custom)).rejects.toThrow("not found");
    await updateReminder(prisma, userId, debtId, first.id, first.updatedAt.toISOString(), { ...custom, message: "Updated" });
    await expect(updateReminder(prisma, userId, debtId, first.id, first.updatedAt.toISOString(), custom)).rejects.toThrow("changed");
    const updated = await getReminder(prisma, userId, first.id);
    if (!updated) throw new Error("Missing reminder.");
    await finishReminder(prisma, userId, debtId, first.id, updated.updatedAt.toISOString(), "CANCELLED");
    expect((await getReminder(prisma, userId, first.id))?.cancellationReason).toBe("Cancelled by user");
    await expect(prisma.reminder.delete({ where: { id: first.id } })).rejects.toThrow();
    await expect(prisma.reminder.update({ where: { id: first.id }, data: { message: "Changed" } })).rejects.toThrow();
    await createReminder(prisma, userId, debtId, custom);
    expect(await listReminders(prisma, userId, { view: "history" })).toHaveLength(1);
  });

  it("cancels due-based reminders on a due-date change but preserves custom and completed history", async () => {
    const due = await createReminder(prisma, userId, debtId, { reminderType: "ON_DUE_DATE", reminderDate: "2026-07-05", message: "Due" });
    const keep = await createReminder(prisma, userId, debtId, custom);
    const completed = await createReminder(prisma, userId, debtId, { reminderType: "BEFORE_DUE_DATE", reminderDate: "2026-07-04", message: "Earlier" });
    await finishReminder(prisma, userId, debtId, completed.id, completed.updatedAt.toISOString(), "COMPLETED");
    await expect(createReminder(prisma, userId, debtId, { reminderType: "BEFORE_DUE_DATE", reminderDate: "2026-07-04", message: "Duplicate" })).rejects.toThrow();
    const debt = await prisma.debt.findUniqueOrThrow({ where: { id: debtId } });
    await updateDebt(prisma, userId, debtId, debt.updatedAt.toISOString(), { title: debt.title, startDate: "2026-01-01", dueDate: "", notes: "" });
    expect((await getReminder(prisma, userId, due.id))?.cancellationReason).toBe("Due date changed");
    expect((await getReminder(prisma, userId, keep.id))?.status).toBe("PENDING");
    expect((await getReminder(prisma, userId, completed.id))?.status).toBe("COMPLETED");
    await expect(createReminder(prisma, userId, debtId, { ...custom, reminderType: "OVERDUE" })).rejects.toThrow("Set a due date");
    await expect(prisma.debt.delete({ where: { id: debtId } })).rejects.toThrow();
    expect(await deleteDebt(prisma, userId, debtId)).toBe("archived");
  });

  it("cancels pending reminders when paid and never restores them after a payment is voided", async () => {
    const reminder = await createReminder(prisma, userId, debtId, custom);
    const paid = await createPayment(prisma, userId, debtId, payment);
    expect((await getReminder(prisma, userId, reminder.id))?.cancellationReason).toBe("Debt paid");
    await expect(createReminder(prisma, userId, debtId, custom)).rejects.toThrow("paid debt");
    await voidPayment(prisma, userId, debtId, paid.id, paid.updatedAt.toISOString(), "");
    expect((await getDebt(prisma, userId, debtId))?.isPaid).toBe(false);
    expect((await getReminder(prisma, userId, reminder.id))?.status).toBe("CANCELLED");
    await createReminder(prisma, userId, debtId, custom);
  });

  it("cancels pending reminders when an edited payment completes the debt", async () => {
    const reminder = await createReminder(prisma, userId, debtId, custom);
    const part = await createPayment(prisma, userId, debtId, { ...payment, amount: "30" });
    await updatePayment(prisma, userId, debtId, part.id, part.updatedAt.toISOString(), payment);
    expect((await getReminder(prisma, userId, reminder.id))?.status).toBe("CANCELLED");
  });

  it("classifies reminder dates at Yangon midnight and serializes duplicate creation", async () => {
    const results = await Promise.allSettled([createReminder(prisma, userId, debtId, custom), createReminder(prisma, userId, debtId, custom)]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(await listReminders(prisma, userId, { view: "upcoming", now: new Date("2026-06-30T17:29:59Z") })).toHaveLength(1);
    expect(await listReminders(prisma, userId, { view: "overdue", now: new Date("2026-07-01T17:30:00Z") })).toHaveLength(1);
  });

  it("serializes reminder creation against full payment", async () => {
    const [reminder, paid] = await Promise.allSettled([
      createReminder(prisma, userId, debtId, custom),
      createPayment(prisma, userId, debtId, payment),
    ]);
    expect(paid.status).toBe("fulfilled");
    if (reminder.status === "fulfilled") {
      expect((await getReminder(prisma, userId, reminder.value.id))?.status).toBe("CANCELLED");
    } else {
      expect(reminder.reason.message).toContain("paid debt");
    }
    expect(await listReminders(prisma, userId, { view: "upcoming" })).toEqual([]);
  });

  it("rechecks the balance after waiting for a concurrent final payment", async () => {
    let release!: () => void;
    let ready!: () => void;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    const locked = new Promise<void>((resolve) => { ready = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Debt" WHERE "id" = ${debtId}::uuid FOR UPDATE`;
      await tx.debtPayment.create({ data: {
        userId, debtId, currency: "MMK", amount: "100", paymentDate: new Date("2099-01-01T00:00:00.000Z"), paymentMethod: "CASH",
      } });
      await cancelRemindersIfPaid(tx, userId, debtId);
      ready();
      await hold;
    }, { timeout: 10000 });
    await Promise.race([locked, holder]);
    const attempt = Promise.allSettled([createReminder(prisma, userId, debtId, custom)]);
    try {
      let waiting = false;
      for (let i = 0; i < 100 && !waiting; i++) {
        const [row] = await prisma.$queryRaw<{ waiting: boolean }[]>`
          SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
            AND wait_event_type = 'Lock' AND query LIKE '%FOR UPDATE OF d%') AS waiting
        `;
        waiting = row.waiting;
        if (!waiting) await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(waiting).toBe(true);
    } finally {
      release();
      await holder;
    }
    const [result] = await attempt;
    expect(result.status).toBe("rejected");
    if (result.status === "rejected") expect(result.reason.message).toContain("paid debt");
    expect(await listReminders(prisma, userId)).toEqual([]);
  });

  it("serializes due-date changes against creating a due-based reminder", async () => {
    const debt = await prisma.debt.findUniqueOrThrow({ where: { id: debtId } });
    const [reminder, edit] = await Promise.allSettled([
      createReminder(prisma, userId, debtId, { reminderType: "ON_DUE_DATE", reminderDate: "2026-07-05", message: "Due" }),
      updateDebt(prisma, userId, debtId, debt.updatedAt.toISOString(), { title: debt.title, startDate: "2026-01-01", dueDate: "2026-07-06", notes: "" }),
    ]);
    expect(edit.status).toBe("fulfilled");
    if (reminder.status === "fulfilled") expect((await getReminder(prisma, userId, reminder.value.id))?.status).toBe("CANCELLED");
    else expect(reminder.reason.message).toContain("does not match");
    expect((await listReminders(prisma, userId)).filter((row) => row.status === "PENDING")).toHaveLength(0);
  });
});
