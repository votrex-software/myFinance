import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { dashboardFilters } from "../lib/dashboard";
import { testDatabaseUrl } from "../../tests/support/test-database";
import { createContact } from "./contacts";
import { archiveDebt, createDebt, listDebts } from "./debts";
import { dashboardActivities, dashboardCurrencies, dashboardMonths, dashboardSummary } from "./dashboard";
import { createPayment, voidPayment } from "./payments";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
const now = new Date("2026-07-01T12:00:00Z");
const filter = dashboardFilters({ period: "custom", currency: "MMK", from: "2026-06-01", to: "2026-06-30" }, now);
let userId = "";
let contactId = "";

beforeEach(async () => {
  if (await prisma.user.count()) throw new Error("The disposable test database must not contain a user.");
  userId = (await prisma.user.create({ data: { email: `${randomUUID()}@example.invalid` } })).id;
  contactId = (await createContact(prisma, userId, { name: "Dashboard contact", contactType: "PERSONAL", phoneNumber: "", email: "", address: "", notes: "" })).id;
});

afterEach(async () => {
  if (!userId) return;
  await prisma.$transaction(async (tx) => {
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

async function debt(type: "RECEIVABLE" | "PAYABLE", amount: string, startDate: string, dueDate = "", currency = "MMK") {
  return createDebt(prisma, userId, { contactId, debtType: type, title: `${type} ${amount}`, principalAmount: amount, currency, startDate, dueDate, notes: "" });
}

async function pay(id: string, amount: string, date: string) {
  return createPayment(prisma, userId, id, { amount, paymentDate: date, paymentMethod: "CASH", transactionId: "", referenceNumber: "", notes: "" });
}

describe("dashboard reporting", () => {
  it("separates period flows from current balances and excludes voids and other currencies", async () => {
    const receivable = await debt("RECEIVABLE", "100", "2026-06-10", "2026-06-25");
    const payable = await debt("PAYABLE", "200", "2026-06-11", "2026-07-03");
    const paid = await debt("RECEIVABLE", "40", "2026-05-01");
    const archived = await debt("PAYABLE", "70", "2026-01-01");
    await archiveDebt(prisma, userId, archived.id);
    await debt("RECEIVABLE", "500.00", "2026-06-01", "", "USD");
    await pay(receivable.id, "20", "2026-06-15");
    await pay(receivable.id, "10", "2026-06-15");
    const voided = await pay(receivable.id, "20", "2026-06-16");
    await voidPayment(prisma, userId, receivable.id, voided.id, voided.updatedAt.toISOString(), "");
    await pay(payable.id, "50", "2026-06-20");
    await pay(paid.id, "40", "2026-07-10");

    const summary = await dashboardSummary(prisma, userId, filter, now);
    expect(summary).toMatchObject({
      lent: "100", borrowed: "200", received: "30", made: "50",
      receivableOutstanding: "70", payableOutstanding: "220",
      receivableOverdue: "70", payableOverdue: "0",
      lentCount: "1", borrowedCount: "1", paidCount: "1", overdueCount: "1",
      activeCount: "1", partiallyPaidCount: "1",
    });
    const months = await dashboardMonths(prisma, userId, filter);
    expect(months.rows).toEqual([{ month: "2026-06", lent: "100", borrowed: "200", received: "30", made: "50" }]);
    expect(await dashboardCurrencies(prisma, userId)).toEqual(["MMK", "USD"]);
    const usd = await dashboardSummary(prisma, userId, dashboardFilters({ period: "all", currency: "USD" }, now), now);
    expect(usd.lent).toBe("500.00");
    expect(usd.receivableOutstanding).toBe("500.00");
    const stranger = randomUUID();
    expect((await dashboardSummary(prisma, stranger, filter, now)).lent).toBe("0");
    expect((await dashboardMonths(prisma, stranger, filter)).rows).toEqual([]);
    expect((await dashboardActivities(prisma, stranger, filter, now)).groups.created).toEqual([]);
    expect((await listDebts(prisma, userId, { type: "RECEIVABLE", currency: "MMK", hasPeriodPayment: true, paymentFrom: "2026-06-01", paymentTo: "2026-06-30" })).map((row) => row.id)).toEqual([receivable.id]);
    expect(await listDebts(prisma, stranger, { currency: "MMK", outstanding: true })).toEqual([]);
  });

  it("returns empty data and paginates activities without fabricating paid timestamps", async () => {
    const all = dashboardFilters({ period: "all", currency: "MMK" }, now);
    expect((await dashboardSummary(prisma, userId, all, now)).lent).toBe("0");
    expect((await dashboardMonths(prisma, userId, all)).rows).toEqual([]);
    for (let index = 0; index < 7; index++) await debt("RECEIVABLE", "10", "2026-06-01", "2026-07-05");
    const first = await dashboardActivities(prisma, userId, all, now);
    expect(first.groups.created).toHaveLength(5);
    expect(first.groups.due).toHaveLength(5);
    expect(first.hasNext).toBe(true);
    const second = await dashboardActivities(prisma, userId, { ...all, activityPage: 2 }, now);
    expect(second.groups.created).toHaveLength(2);
    expect(second.groups.due).toHaveLength(2);
    expect(second.hasNext).toBe(false);
    expect(second.groups.paid).toHaveLength(0);
  });

  it("uses Yangon timestamp boundaries for activities and retains exact large totals", async () => {
    const before = await debt("RECEIVABLE", "999999999999999999999999", "2026-06-01");
    const inside = await debt("RECEIVABLE", "1", "2026-06-01");
    await prisma.debt.update({ where: { id: before.id }, data: { createdAt: new Date("2026-05-31T17:29:59.999Z") } });
    await prisma.debt.update({ where: { id: inside.id }, data: { createdAt: new Date("2026-05-31T17:30:00.000Z") } });
    expect((await dashboardSummary(prisma, userId, filter, now)).lent).toBe("1000000000000000000000000");
    expect((await dashboardActivities(prisma, userId, filter, now)).groups.created.map((row) => row.debtId)).toEqual([inside.id]);
  });

  it("paginates monthly events without losing exact values", async () => {
    for (let year = 2023; year <= 2025; year++) {
      for (let month = 1; month <= 9; month++) {
        await debt("RECEIVABLE", "1", `${year}-${String(month).padStart(2, "0")}-01`);
      }
    }
    const all = dashboardFilters({ period: "all", currency: "MMK" }, now);
    const first = await dashboardMonths(prisma, userId, all);
    const second = await dashboardMonths(prisma, userId, { ...all, chartPage: 2 });
    expect(first.rows).toHaveLength(24);
    expect(first.hasNext).toBe(true);
    expect(second.rows.map((row) => row.month)).toEqual(["2023-01", "2023-02", "2023-03"]);
    expect(second.hasNext).toBe(false);
    expect((await dashboardSummary(prisma, userId, all, now)).lent).toBe("27");
  });
});
