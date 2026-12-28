import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { testDatabaseUrl } from "../../tests/support/test-database";
import { createContact } from "./contacts";
import { archiveDebt, createDebt, getDebt, listDebts } from "./debts";
import { createPayment, getPayment, listPayments, updatePayment, voidPayment } from "./payments";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
let userId = "";
let debtId = "";
const payment = { amount: "30", paymentDate: "2099-01-01", paymentMethod: "CASH" as const, transactionId: "", referenceNumber: "", notes: "" };

beforeEach(async () => {
  if (await prisma.user.count()) throw new Error("The disposable test database must not contain a user.");
  userId = (await prisma.user.create({ data: { email: `${randomUUID()}@example.invalid` } })).id;
  const contact = await createContact(prisma, userId, { name: "Test", contactType: "PERSONAL", phoneNumber: "", email: "", address: "", notes: "" });
  debtId = (await createDebt(prisma, userId, { contactId: contact.id, debtType: "RECEIVABLE", title: "Test debt", principalAmount: "100", currency: "MMK", startDate: "2020-01-01", dueDate: "2020-12-31", notes: "" })).id;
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

describe("debt payments", () => {
  it("recalculates exact balances and status after partial, full, edited and voided payments", async () => {
    const first = await createPayment(prisma, userId, debtId, payment);
    let debt = await getDebt(prisma, userId, debtId);
    expect([debt?.totalPaid.toFixed(), debt?.remaining.toFixed(), debt?.progress.toFixed(2), debt?.status]).toEqual(["30", "70", "30.00", "OVERDUE"]);
    expect(debt?.hasPayment).toBe(true);
    const second = await createPayment(prisma, userId, debtId, { ...payment, amount: "70", paymentMethod: "BANK_TRANSFER", transactionId: "TXN-BANK-1" });
    debt = await getDebt(prisma, userId, debtId);
    expect([debt?.remaining.toFixed(), debt?.status]).toEqual(["0", "PAID"]);
    expect((await listDebts(prisma, userId, { status: "PAID" })).map((row) => row.id)).toEqual([debtId]);
    await expect(createPayment(prisma, userId, debtId, { ...payment, amount: "1" })).rejects.toThrow("exceeds");
    await expect(updatePayment(prisma, userId, debtId, first.id, first.updatedAt.toISOString(), { ...payment, amount: "31" })).rejects.toThrow("exceeds");
    await updatePayment(prisma, userId, debtId, first.id, first.updatedAt.toISOString(), { ...payment, amount: "20" });
    await expect(updatePayment(prisma, userId, debtId, first.id, first.updatedAt.toISOString(), payment)).rejects.toThrow("changed");
    debt = await getDebt(prisma, userId, debtId);
    expect([debt?.totalPaid.toFixed(), debt?.remaining.toFixed(), debt?.status]).toEqual(["90", "10", "OVERDUE"]);
    await voidPayment(prisma, userId, debtId, second.id, second.updatedAt.toISOString(), "Duplicate");
    debt = await getDebt(prisma, userId, debtId);
    expect([debt?.principalAmount.toFixed(), debt?.totalPaid.toFixed(), debt?.remaining.toFixed()]).toEqual(["100", "20", "80"]);
    const history = await getPayment(prisma, userId, debtId, second.id);
    if (!history) throw new Error("Missing test payment.");
    expect(history?.voidedAt).not.toBeNull();
    expect(history?.revisions[0]).toMatchObject({ action: "VOID", snapshot: { amount: "70", voidReason: "Duplicate" } });
    expect((await getPayment(prisma, userId, debtId, first.id))?.revisions[0]).toMatchObject({ action: "EDIT", snapshot: { amount: "30" } });
    await expect(prisma.debtPayment.delete({ where: { id: second.id } })).rejects.toThrow();
    await expect(prisma.debtPaymentRevision.delete({ where: { id: history.revisions[0].id } })).rejects.toThrow();
    await expect(voidPayment(prisma, userId, debtId, second.id, second.updatedAt.toISOString(), "")).rejects.toThrow("Voided");
  });

  it("prevents concurrent overpayments and preserves full precision", async () => {
    const attempts = await Promise.allSettled([
      createPayment(prisma, userId, debtId, { ...payment, amount: "70" }),
      createPayment(prisma, userId, debtId, { ...payment, amount: "70" }),
    ]);
    expect(attempts.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(attempts.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect((await getDebt(prisma, userId, debtId))?.remaining.toFixed()).toBe("30");
    const debt = await prisma.debt.findUniqueOrThrow({ where: { id: debtId } });
    const large = await createDebt(prisma, userId, { contactId: debt.contactId, debtType: "PAYABLE", title: "Large", principalAmount: "100000000000000000000001", currency: "MMK", startDate: "2020-01-01", dueDate: "", notes: "" });
    await createPayment(prisma, userId, large.id, { ...payment, amount: "100000000000000000000000" });
    const largeRemaining = await getDebt(prisma, userId, large.id);
    expect(largeRemaining?.remaining.toFixed()).toBe("1");
    expect(largeRemaining?.progress.toFixed(2)).toBe("99.99");
    await createPayment(prisma, userId, large.id, { ...payment, amount: "1" });
    expect((await getDebt(prisma, userId, large.id))?.status).toBe("PAID");
  });

  it("serializes concurrent edits against new payments", async () => {
    const first = await createPayment(prisma, userId, debtId, payment);
    const attempts = await Promise.allSettled([
      updatePayment(prisma, userId, debtId, first.id, first.updatedAt.toISOString(), { ...payment, amount: "60" }),
      createPayment(prisma, userId, debtId, { ...payment, amount: "50" }),
    ]);
    expect(attempts.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(attempts.filter((result) => result.status === "rejected")).toHaveLength(1);
    const debt = await getDebt(prisma, userId, debtId);
    expect(["60", "80"]).toContain(debt?.totalPaid.toFixed());
  });

  it("filters history and validates non-MMK currency precision", async () => {
    const first = await createPayment(prisma, userId, debtId, { ...payment, paymentDate: "2020-06-01" });
    const second = await createPayment(prisma, userId, debtId, { ...payment, amount: "10", paymentDate: "2021-06-01", paymentMethod: "MOBILE_WALLET", transactionId: "TXN-WALLET-1" });
    expect((await listPayments(prisma, userId, debtId, { from: "2020-01-01", to: "2020-12-31" })).map((row) => row.id)).toEqual([first.id]);
    expect((await listPayments(prisma, userId, debtId, { method: "MOBILE_WALLET" })).map((row) => row.id)).toEqual([second.id]);
    const debt = await prisma.debt.findUniqueOrThrow({ where: { id: debtId } });
    const usd = await createDebt(prisma, userId, { contactId: debt.contactId, debtType: "PAYABLE", title: "USD", principalAmount: "2.50", currency: "USD", startDate: "2020-01-01", dueDate: "", notes: "" });
    await expect(createPayment(prisma, userId, usd.id, { ...payment, amount: "0.001" })).rejects.toThrow("precision");
    await createPayment(prisma, userId, usd.id, { ...payment, amount: "1.25" });
    expect((await getDebt(prisma, userId, usd.id))?.remaining.toFixed()).toBe("1.25");
  });

  it("requires and stores transaction IDs for bank and wallet payments, including revisions", async () => {
    await expect(createPayment(prisma, userId, debtId, { ...payment, paymentMethod: "BANK_TRANSFER" })).rejects.toThrow("transaction ID");
    await expect(createPayment(prisma, userId, debtId, { ...payment, paymentMethod: "MOBILE_WALLET", transactionId: "   " })).rejects.toThrow("transaction ID");
    const created = await createPayment(prisma, userId, debtId, { ...payment, paymentMethod: "BANK_TRANSFER", transactionId: "  BANK-001  " });
    expect(created.transactionId).toBe("BANK-001");
    await updatePayment(prisma, userId, debtId, created.id, created.updatedAt.toISOString(), { ...payment, paymentMethod: "BANK_TRANSFER", transactionId: "BANK-002" });
    const edited = await getPayment(prisma, userId, debtId, created.id);
    expect(edited?.transactionId).toBe("BANK-002");
    expect(edited?.revisions[0].snapshot).toMatchObject({ transactionId: "BANK-001" });
    await voidPayment(prisma, userId, debtId, created.id, edited!.updatedAt.toISOString(), "Duplicate");
    const voided = await getPayment(prisma, userId, debtId, created.id);
    expect(voided?.transactionId).toBe("BANK-002");
    expect(voided?.revisions[0].snapshot).toMatchObject({ transactionId: "BANK-002", voidReason: "Duplicate" });
  });

  it("validates amounts and ownership and permits only corrections for archived debts", async () => {
    for (const amount of ["0", "-1", "1.5", "NaN", "101"]) {
      await expect(createPayment(prisma, userId, debtId, { ...payment, amount })).rejects.toThrow();
    }
    const record = await createPayment(prisma, userId, debtId, payment);
    const stranger = randomUUID();
    expect(await getPayment(prisma, stranger, debtId, record.id)).toBeNull();
    expect(await listPayments(prisma, stranger, debtId)).toHaveLength(0);
    await expect(createPayment(prisma, stranger, debtId, payment)).rejects.toThrow("not found");
    await expect(updatePayment(prisma, stranger, debtId, record.id, record.updatedAt.toISOString(), payment)).rejects.toThrow("not found");
    await expect(voidPayment(prisma, stranger, debtId, record.id, record.updatedAt.toISOString(), "")).rejects.toThrow("not found");
    await archiveDebt(prisma, userId, debtId);
    await expect(createPayment(prisma, userId, debtId, payment)).rejects.toThrow("archived");
    await updatePayment(prisma, userId, debtId, record.id, record.updatedAt.toISOString(), { ...payment, amount: "20" });
    const updated = await getPayment(prisma, userId, debtId, record.id);
    if (!updated) throw new Error("Missing test payment.");
    await voidPayment(prisma, userId, debtId, record.id, updated.updatedAt.toISOString(), "");
    expect((await getDebt(prisma, userId, debtId))?.remaining.toFixed()).toBe("100");
  });
});
