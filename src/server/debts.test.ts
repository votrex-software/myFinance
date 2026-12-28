import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { testDatabaseUrl } from "../../tests/support/test-database";
import { createContact, deleteContact, getContact, listContacts, updateContact } from "./contacts";
import { createDebt, deleteDebt, getDebt, listDebts, updateDebt } from "./debts";
import { createPayment, voidPayment } from "./payments";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
const contactInput = { name: "Example", contactType: "PERSONAL" as const, phoneNumber: "", email: "", address: "", notes: "" };
let userId = "";

beforeEach(async () => {
  if (await prisma.user.count()) throw new Error("The disposable test database must not contain a user.");
  userId = (await prisma.user.create({ data: { email: `${randomUUID()}@example.invalid` } })).id;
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

describe("contacts and debts", () => {
  it("creates, searches, edits, and deletes unreferenced contacts with owner checks", async () => {
    const contact = await createContact(prisma, userId, contactInput);
    await updateContact(prisma, userId, contact.id, { ...contactInput, name: "Example Business", contactType: "BUSINESS", email: "hello@example.invalid" });
    expect((await listContacts(prisma, userId, "business", "BUSINESS")).map((row) => row.id)).toEqual([contact.id]);
    expect(await listContacts(prisma, userId, "", "PERSONAL")).toHaveLength(0);
    const stranger = randomUUID();
    expect(await getContact(prisma, stranger, contact.id)).toBeNull();
    await expect(updateContact(prisma, stranger, contact.id, contactInput)).rejects.toThrow("not found");
    await expect(deleteContact(prisma, stranger, contact.id)).rejects.toThrow("not found");
    await expect(createContact(prisma, userId, { ...contactInput, email: "invalid" })).rejects.toThrow("email");
    await deleteContact(prisma, userId, contact.id);
    expect(await getContact(prisma, userId, contact.id)).toBeNull();
  });

  it("protects principal and debt history, derives status, and enforces ownership", async () => {
    const contact = await createContact(prisma, userId, contactInput);
    const input = {
      contactId: contact.id, debtType: "RECEIVABLE" as const, title: "Loan", principalAmount: "100000000000000000000001",
      currency: "MMK", startDate: "2020-01-01", dueDate: "2020-12-31", notes: "",
    };
    const debt = await createDebt(prisma, userId, input);
    const payable = await createDebt(prisma, userId, { ...input, debtType: "PAYABLE", currency: "USD", principalAmount: "1.25", dueDate: "" });
    expect((await listDebts(prisma, userId, { status: "OVERDUE" })).map((row) => row.id)).toEqual([debt.id]);
    expect((await listDebts(prisma, userId, { type: "PAYABLE" })).map((row) => row.id)).toEqual([payable.id]);
    expect(await listDebts(prisma, userId, { status: "PAID" })).toHaveLength(0);
    expect(await getDebt(prisma, randomUUID(), debt.id)).toBeNull();
    await expect(createDebt(prisma, randomUUID(), input)).rejects.toThrow("contact");
    await expect(updateDebt(prisma, randomUUID(), debt.id, debt.updatedAt.toISOString(), { title: "x", startDate: "2020-01-01", dueDate: "", notes: "" })).rejects.toThrow("not found");
    await expect(prisma.debt.update({ where: { id: debt.id }, data: { principalAmount: "1" } })).rejects.toThrow();
    const payment = await createPayment(prisma, userId, debt.id, { amount: "1", paymentDate: "2020-01-01", paymentMethod: "CASH", transactionId: "", referenceNumber: "", notes: "" });
    await voidPayment(prisma, userId, debt.id, payment.id, payment.updatedAt.toISOString(), "");
    await expect(prisma.debt.delete({ where: { id: debt.id } })).rejects.toThrow();
    expect(await deleteDebt(prisma, userId, debt.id)).toBe("archived");
    expect(await deleteContact(prisma, userId, contact.id)).toBe("archived");
    await expect(createDebt(prisma, userId, input)).rejects.toThrow("active contact");
    const retained = await getDebt(prisma, userId, debt.id);
    expect(retained?.principalAmount.toFixed()).toBe(input.principalAmount);
    expect(retained?.interestType).toBe("NONE");
    expect(retained?.interestRate).toBeNull();
    expect(retained?.archivedAt).not.toBeNull();
    expect(await listDebts(prisma, userId)).toHaveLength(2);
  });

  it("deletes only debts with no payment history and enforces ownership", async () => {
    const contact = await createContact(prisma, userId, contactInput);
    const debt = await createDebt(prisma, userId, { contactId: contact.id, debtType: "PAYABLE", title: "Unused", principalAmount: "10", currency: "MMK", startDate: "2026-01-01", dueDate: "", notes: "" });
    await expect(deleteDebt(prisma, randomUUID(), debt.id)).rejects.toThrow("not found");
    expect(await deleteDebt(prisma, userId, debt.id)).toBe("deleted");
    expect(await getDebt(prisma, userId, debt.id)).toBeNull();
    expect(await deleteContact(prisma, userId, contact.id)).toBe("deleted");
  });

  it("serializes deletion against recording a payment", async () => {
    const contact = await createContact(prisma, userId, contactInput);
    const debt = await createDebt(prisma, userId, { contactId: contact.id, debtType: "RECEIVABLE", title: "Concurrent", principalAmount: "10", currency: "MMK", startDate: "2026-01-01", dueDate: "", notes: "" });
    const [removal, payment] = await Promise.allSettled([
      deleteDebt(prisma, userId, debt.id),
      createPayment(prisma, userId, debt.id, { amount: "1", paymentDate: "2026-01-01", paymentMethod: "CASH", transactionId: "", referenceNumber: "", notes: "" }),
    ]);
    expect(removal.status).toBe("fulfilled");
    if (removal.status !== "fulfilled") throw new Error("Debt removal failed.");
    if (removal.value === "deleted") {
      expect(payment.status).toBe("rejected");
      expect(await getDebt(prisma, userId, debt.id)).toBeNull();
    } else {
      expect(payment.status).toBe("fulfilled");
      expect((await getDebt(prisma, userId, debt.id))?.archivedAt).not.toBeNull();
      expect(await prisma.debtPayment.count({ where: { debtId: debt.id } })).toBe(1);
    }
  });

  it("updates editable details and rejects stale versions", async () => {
    const contact = await createContact(prisma, userId, contactInput);
    const debt = await createDebt(prisma, userId, { contactId: contact.id, debtType: "PAYABLE", title: "Original", principalAmount: "10", currency: "MMK", startDate: "2026-01-01", dueDate: "", notes: "" });
    const edit = { title: "Updated", startDate: "2026-01-01", dueDate: "2099-01-01", notes: "Note" };
    await updateDebt(prisma, userId, debt.id, debt.updatedAt.toISOString(), edit);
    await expect(updateDebt(prisma, userId, debt.id, debt.updatedAt.toISOString(), edit)).rejects.toThrow("changed");
    expect(await getDebt(prisma, userId, debt.id)).toMatchObject({ title: "Updated", status: "ACTIVE", notes: "Note" });
  });
});
