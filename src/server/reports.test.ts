import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { dashboardFilters } from "../lib/dashboard";
import { reportFilterSchema, reportPageSize } from "../lib/reports";
import { testDatabaseUrl } from "../../tests/support/test-database";
import { createContact } from "./contacts";
import { dashboardSummary } from "./dashboard";
import { archiveDebt, createDebt } from "./debts";
import { createPayment, voidPayment } from "./payments";
import { reportContacts, reportDebts, reportPayments, reportSummary } from "./reports";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
const now = new Date("2026-07-01T12:00:00Z");
const filters = reportFilterSchema.parse({ from: "2026-06-01", to: "2026-06-30" });
let userId = "";
let contactId = "";

beforeEach(async () => {
  if (await prisma.user.count()) throw new Error("The disposable test database must not contain a user.");
  userId = (await prisma.user.create({ data: { email: `${randomUUID()}@example.invalid` } })).id;
  contactId = (await createContact(prisma, userId, { name: "Report contact", contactType: "PERSONAL", phoneNumber: "", email: "", address: "", notes: "" })).id;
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
async function pay(id: string, amount: string, date: string, method: "CASH" | "BANK_TRANSFER" = "CASH") {
  return createPayment(prisma, userId, id, { amount, paymentDate: date, paymentMethod: method, transactionId: method === "CASH" ? "" : "BANK-TXN-1", referenceNumber: "ref", notes: "" });
}

describe("debt reports", () => {
  it("matches dashboard period flows and current balances, excluding voids and other currencies", async () => {
    const receivable = await debt("RECEIVABLE", "100", "2026-06-10", "2026-06-25");
    const payable = await debt("PAYABLE", "200", "2026-06-11", "2026-07-03");
    const paid = await debt("RECEIVABLE", "40", "2026-05-01");
    const archived = await debt("PAYABLE", "70", "2026-01-01");
    await archiveDebt(prisma, userId, archived.id);
    await debt("RECEIVABLE", "500.00", "2026-06-01", "", "USD");
    await pay(receivable.id, "20", "2026-06-15");
    await pay(receivable.id, "10", "2026-06-16", "BANK_TRANSFER");
    const voided = await pay(receivable.id, "20", "2026-06-16");
    await voidPayment(prisma, userId, receivable.id, voided.id, voided.updatedAt.toISOString(), "");
    await pay(payable.id, "50", "2026-06-20");
    await pay(paid.id, "40", "2026-07-10");

    const summary = await reportSummary(prisma, userId, filters, now);
    expect(summary).toMatchObject({ lent: "100", borrowed: "200", received: "30", made: "50", receivableOutstanding: "70", payableOutstanding: "220", paidCount: "1", overdueCount: "1", receivableOverdue: "70" });
    const dashboard = await dashboardSummary(prisma, userId, dashboardFilters({ period: "custom", currency: "MMK", from: filters.from, to: filters.to }, now), now);
    for (const key of ["lent", "borrowed", "received", "made", "receivableOutstanding", "payableOutstanding", "paidCount", "overdueCount"] as const) {
      expect(summary[key]).toBe(dashboard[key]);
    }
    const contact = (await reportContacts(prisma, userId, filters, 20, 0, now))[0];
    expect(contact).toMatchObject({ lent: "100", borrowed: "200", receivableOutstanding: "70", payableOutstanding: "220", activeCount: "3", paidCount: "1" });
    const overdue = await reportDebts(prisma, userId, filters, 20, 0, true, now);
    expect(overdue).toMatchObject([{ id: receivable.id, principal: "100", remaining: "70", daysOverdue: 6, status: "OVERDUE" }]);
    expect(await reportPayments(prisma, userId, filters, 20, 0, now)).toHaveLength(3);
    expect((await prisma.debt.findUniqueOrThrow({ where: { id: receivable.id } })).principalAmount.toString()).toBe("100");

    const bank = { ...filters, method: "BANK_TRANSFER" as const };
    expect(await reportSummary(prisma, userId, bank, now)).toMatchObject({ lent: "100", received: "10", receivableOutstanding: "70", payableOutstanding: "0" });
    expect(await reportPayments(prisma, userId, bank, 20, 0, now)).toMatchObject([{ amount: "10", transactionId: "BANK-TXN-1" }]);
    expect((await reportDebts(prisma, userId, bank, 20, 0, false, now)).map((row) => row.id)).toEqual([receivable.id]);
    expect((await reportDebts(prisma, userId, { ...filters, status: "PAID" }, 20, 0, false, now)).map((row) => row.id)).toEqual([paid.id]);
    expect((await reportSummary(prisma, userId, { ...filters, currency: "USD" }, now)).lent).toBe("500.00");
  });

  it("isolates owner and contact filters, includes unreferenced contacts, and paginates without duplicates", async () => {
    const stranger = randomUUID();
    const other = await createContact(prisma, userId, { name: "Unreferenced", contactType: "BUSINESS", phoneNumber: "", email: "", address: "", notes: "" });
    for (let i = 0; i < reportPageSize + 1; i++) await debt("RECEIVABLE", "1", "2026-06-01");
    const first = await reportDebts(prisma, userId, filters, reportPageSize, 0, false, now);
    const second = await reportDebts(prisma, userId, filters, reportPageSize, reportPageSize, false, now);
    expect(first).toHaveLength(reportPageSize);
    expect(second).toHaveLength(1);
    expect(new Set([...first, ...second].map((row) => row.id)).size).toBe(reportPageSize + 1);
    expect((await reportContacts(prisma, userId, filters, 20, 0, now)).map((row) => row.id)).toContain(other.id);
    expect(await reportContacts(prisma, userId, { ...filters, contact: other.id, type: "PAYABLE" }, 20, 0, now)).toEqual([]);
    expect((await reportSummary(prisma, stranger, filters, now)).lent).toBe("0");
    expect(await reportContacts(prisma, stranger, filters, 20, 0, now)).toEqual([]);
    expect(await reportPayments(prisma, stranger, filters, 20, 0, now)).toEqual([]);
    expect(await reportDebts(prisma, stranger, filters, 20, 0, false, now)).toEqual([]);
  });

  it("uses Yangon calendar dates and a consistent transaction snapshot", async () => {
    const item = await debt("RECEIVABLE", "999999999999999999999999", "2026-06-01", "2026-07-01");
    const afterMidnightInYangon = new Date("2026-07-01T18:00:00Z");
    expect((await reportDebts(prisma, userId, filters, 20, 0, true, afterMidnightInYangon))[0]).toMatchObject({
      id: item.id, daysOverdue: 1, remaining: "999999999999999999999999",
    });
    await prisma.$transaction(async (tx) => {
      expect((await reportSummary(tx, userId, filters, now)).receivableOutstanding).toBe("999999999999999999999999");
      await pay(item.id, "1", "2026-06-30");
      expect((await reportSummary(tx, userId, filters, now)).receivableOutstanding).toBe("999999999999999999999999");
      expect(await reportPayments(tx, userId, filters, 20, 0, now)).toEqual([]);
    }, { isolationLevel: "RepeatableRead" });
    expect((await reportSummary(prisma, userId, filters, now)).receivableOutstanding).toBe("999999999999999999999998");
  });
});
