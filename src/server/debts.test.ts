import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { testDatabaseUrl } from "../../tests/support/test-database";
import { archiveContact, createContact, deleteContact, getContact, listContacts, updateContact } from "./contacts";
import { archiveDebt, createDebt, getDebt, listDebts, updateDebt } from "./debts";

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
    await expect(prisma.debt.delete({ where: { id: debt.id } })).rejects.toThrow();
    await expect(deleteContact(prisma, userId, contact.id)).rejects.toThrow("debt history");
    await archiveDebt(prisma, userId, debt.id);
    await archiveContact(prisma, userId, contact.id);
    await expect(createDebt(prisma, userId, input)).rejects.toThrow("active contact");
    const retained = await getDebt(prisma, userId, debt.id);
    expect(retained?.principalAmount.toFixed()).toBe(input.principalAmount);
    expect(retained?.interestType).toBe("NONE");
    expect(retained?.interestRate).toBeNull();
    expect(retained?.archivedAt).not.toBeNull();
    expect(await listDebts(prisma, userId)).toHaveLength(2);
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
