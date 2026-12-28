import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { testDatabaseUrl } from "../../tests/support/test-database";
import { createContact } from "./contacts";
import { createDebt, getDebt } from "./debts";
import { hashPassword, verifyPassword } from "./password";
import { createPayment, getPayment } from "./payments";
import { getReceiptForPayment } from "./receipts";
import { validateSessionActivity } from "./sessions";
import {
  changePassword,
  exportUserData,
  getAboutInfo,
  getSecurityOverview,
  getSettings,
  updateDebtPreferences,
  updateGeneralSettings,
  updateNotificationPreferences,
  updatePaymentReceiptPreferences,
  updateProfile,
  updateSecurityPreferences,
  updateTheme,
} from "./settings";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
let userIds: string[] = [];

async function makeUser() {
  const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.invalid` } });
  userIds.push(user.id);
  return user;
}

async function cleanupUser(userId: string) {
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
}

beforeEach(async () => {
  if (await prisma.user.count()) throw new Error("The disposable test database must not contain a user.");
  userIds = [];
});

afterEach(async () => {
  for (const userId of userIds) await cleanupUser(userId);
  userIds = [];
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function ledger(userId: string, principal = "100", dueDate = "2099-01-01") {
  const contact = await createContact(prisma, userId, { name: "Settings contact", contactType: "PERSONAL", phoneNumber: "", email: "", address: "", notes: "" });
  const debt = await createDebt(prisma, userId, {
    contactId: contact.id, debtType: "RECEIVABLE", title: "Settings debt", principalAmount: principal,
    currency: "MMK", startDate: "2026-01-01", dueDate, notes: "",
  });
  return { contact, debt };
}

const paymentInput = { amount: "30", paymentDate: "2026-01-02", paymentMethod: "CASH" as const, transactionId: "REF-TXN-1", referenceNumber: "REF-1", notes: "" };

describe("settings", () => {
  it("creates defaults on first read and retrieves owner-scoped values", async () => {
    const user = await makeUser();
    const settings = await getSettings(prisma, user.id);
    expect(settings).toMatchObject({
      userId: user.id, email: user.email, defaultCurrency: "MMK", timezone: "Asia/Yangon",
      dateFormat: "DD_MM_YYYY", language: "EN", theme: "SYSTEM",
      defaultDebtType: "RECEIVABLE", defaultInterestType: "NONE", defaultInterestRate: null,
      interestCalculationMethod: "SIMPLE", allowOverpayment: false, defaultDueDateDays: null,
      enableDueDateReminders: true, reminderDaysBefore: 1, enableDueTodayNotification: true, enableOverdueNotification: true,
      defaultPaymentMethod: "CASH", receiptPrefix: "PAY", autoGenerateReceiptNumber: true,
      autoLogoutMinutes: 240, lastDataExportAt: null,
    });
    expect(await prisma.userSettings.count({ where: { userId: user.id } })).toBe(1);
    const second = await getSettings(prisma, user.id);
    expect(second.id).toBe(settings.id);
    await expect(getSettings(prisma, randomUUID())).rejects.toThrow("Account not found");
  });

  it("updates profile, general, debt, notification, receipt, and security preferences with validation", async () => {
    const user = await makeUser();
    await updateProfile(prisma, user.id, { name: "Updated Owner", phoneNumber: "+95 9 123 456", image: "data:image/png;base64,iVBORw0KGgo=" });
    await expect(updateProfile(prisma, user.id, { name: "", phoneNumber: "", image: "" })).rejects.toThrow("Enter your name");
    await expect(updateProfile(prisma, user.id, { name: "Owner", phoneNumber: "bad<script>", image: "" })).rejects.toThrow("phone number");
    await expect(updateProfile(prisma, user.id, { name: "Owner", phoneNumber: "", image: "data:image/gif;base64,AAAA" })).rejects.toThrow("PNG, JPEG, or WebP");

    const general = { defaultCurrency: "usd", timezone: "Europe/London", dateFormat: "YYYY_MM_DD" as const, language: "MY" as const, theme: "DARK" as const };
    await updateGeneralSettings(prisma, user.id, general);
    let settings = await getSettings(prisma, user.id);
    expect(settings).toMatchObject({ name: "Updated Owner", phoneNumber: "+95 9 123 456", defaultCurrency: "USD", timezone: "Europe/London", dateFormat: "YYYY_MM_DD", language: "MY", theme: "DARK" });
    expect(settings.email).toBe(user.email);
    await expect(updateGeneralSettings(prisma, user.id, { ...general, defaultCurrency: "ZZZ" })).rejects.toThrow("supported ISO currency");
    await expect(updateGeneralSettings(prisma, user.id, { ...general, timezone: "Not/AZone" })).rejects.toThrow("valid IANA timezone");
    await updateTheme(prisma, user.id, "LIGHT");
    expect((await getSettings(prisma, user.id)).theme).toBe("LIGHT");

    await updateDebtPreferences(prisma, user.id, {
      defaultDebtType: "PAYABLE", defaultInterestType: "FIXED", defaultInterestRate: "5.5",
      interestCalculationMethod: "COMPOUND", allowOverpayment: false, defaultDueDateDays: 15,
    });
    settings = await getSettings(prisma, user.id);
    expect(settings).toMatchObject({ defaultDebtType: "PAYABLE", defaultInterestType: "FIXED", defaultInterestRate: "5.5", interestCalculationMethod: "COMPOUND", defaultDueDateDays: 15 });
    await expect(updateDebtPreferences(prisma, user.id, { defaultDebtType: "PAYABLE", defaultInterestType: "FIXED", defaultInterestRate: "101", interestCalculationMethod: "SIMPLE", allowOverpayment: false, defaultDueDateDays: 15 })).rejects.toThrow("between 0 and 100");
    await expect(updateDebtPreferences(prisma, user.id, { defaultDebtType: "PAYABLE", defaultInterestType: "NONE", defaultInterestRate: "5", interestCalculationMethod: "SIMPLE", allowOverpayment: false, defaultDueDateDays: null })).rejects.toThrow("must be blank");
    await expect(updateDebtPreferences(prisma, user.id, { defaultDebtType: "PAYABLE", defaultInterestType: "NONE", defaultInterestRate: "", interestCalculationMethod: "SIMPLE", allowOverpayment: true, defaultDueDateDays: null })).rejects.toThrow("Overpayment");

    await updateNotificationPreferences(prisma, user.id, { enableDueDateReminders: false, reminderDaysBefore: 7, enableDueTodayNotification: false, enableOverdueNotification: false });
    settings = await getSettings(prisma, user.id);
    expect(settings).toMatchObject({ enableDueDateReminders: false, reminderDaysBefore: 7, enableDueTodayNotification: false, enableOverdueNotification: false });
    await expect(updateNotificationPreferences(prisma, user.id, { enableDueDateReminders: true, reminderDaysBefore: 0, enableDueTodayNotification: true, enableOverdueNotification: true })).rejects.toThrow("between 1 and 365");
    await expect(updateNotificationPreferences(prisma, user.id, { enableDueDateReminders: true, reminderDaysBefore: 400, enableDueTodayNotification: true, enableOverdueNotification: true })).rejects.toThrow("between 1 and 365");

    await updatePaymentReceiptPreferences(prisma, user.id, { defaultPaymentMethod: "BANK_TRANSFER", receiptPrefix: "rcp", autoGenerateReceiptNumber: false, receiptDisplayName: "Owner Finance", receiptContactInformation: "Yangon", receiptFooterMessage: "Thank you" });
    settings = await getSettings(prisma, user.id);
    expect(settings).toMatchObject({ defaultPaymentMethod: "BANK_TRANSFER", receiptPrefix: "RCP", autoGenerateReceiptNumber: false, receiptDisplayName: "Owner Finance", receiptContactInformation: "Yangon", receiptFooterMessage: "Thank you" });
    await expect(updatePaymentReceiptPreferences(prisma, user.id, { defaultPaymentMethod: "CASH", receiptPrefix: "bad prefix", autoGenerateReceiptNumber: true, receiptDisplayName: "", receiptContactInformation: "", receiptFooterMessage: "" })).rejects.toThrow();

    await updateSecurityPreferences(prisma, user.id, { autoLogoutMinutes: 30 });
    expect((await getSettings(prisma, user.id)).autoLogoutMinutes).toBe(30);
    await expect(updateSecurityPreferences(prisma, user.id, { autoLogoutMinutes: 45 as never })).rejects.toThrow();
  });

  it("isolates settings and exports per owner without trusting client-supplied user ids", async () => {
    const first = await makeUser();
    const firstLedger = await ledger(first.id);
    await updateProfile(prisma, first.id, { name: "First", phoneNumber: "", image: "" });
    await updateGeneralSettings(prisma, first.id, { defaultCurrency: "USD", timezone: "Asia/Yangon", dateFormat: "MM_DD_YYYY", language: "EN", theme: "DARK" });
    const firstSettings = await getSettings(prisma, first.id);
    expect(firstSettings).toMatchObject({ name: "First", defaultCurrency: "USD", dateFormat: "MM_DD_YYYY", theme: "DARK" });
    const exportFirst = await exportUserData(prisma, first.id);
    expect(exportFirst.data.debts.map((debt) => debt.id)).toEqual([firstLedger.debt.id]);
    expect(exportFirst.data.contacts.map((contact) => contact.name)).toEqual(["Settings contact"]);

    await cleanupUser(first.id);
    userIds = userIds.filter((id) => id !== first.id);

    const second = await makeUser();
    const secondSettings = await getSettings(prisma, second.id);
    expect(secondSettings).toMatchObject({ name: "Owner", defaultCurrency: "MMK", dateFormat: "DD_MM_YYYY", theme: "SYSTEM", receiptPrefix: "PAY", defaultPaymentMethod: "CASH", lastDataExportAt: null });
    const exportSecond = await exportUserData(prisma, second.id);
    expect(exportSecond.data.user.id).toBe(second.id);
    expect(exportSecond.data.settings?.userId).toBe(second.id);
    expect(exportSecond.data.debts).toHaveLength(0);
    expect(exportSecond.data.contacts).toHaveLength(0);
    expect(exportSecond.data.paymentReceipts).toHaveLength(0);
    expect((await getSettings(prisma, second.id)).lastDataExportAt).not.toBeNull();
  });

  it("exports complete owner data with integrity metadata and excludes authentication secrets", async () => {
    const user = await makeUser();
    const passwordHash = await hashPassword("existing-password-123");
    await prisma.authAccount.create({ data: { accountId: user.id, providerId: "credential", userId: user.id, password: passwordHash } });
    await prisma.authSession.create({ data: { userId: user.id, token: randomBytes(24).toString("hex"), expiresAt: new Date(Date.now() + 3600_000) } });
    const { debt } = await ledger(user.id);
    const payment = await createPayment(prisma, user.id, debt.id, paymentInput);
    const exported = await exportUserData(prisma, user.id);
    expect(exported.format).toBe("myfinance-data-export");
    expect(exported.version).toBe(1);
    expect(exported.integrity.algorithm).toBe("sha256");
    expect(exported.integrity.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(exported.data.user.email).toBe(user.email);
    expect(exported.data.debtPayments.map((item) => item.id)).toEqual([payment.id]);
    expect(exported.data.debtPayments[0].transactionId).toBe("REF-TXN-1");
    expect(exported.data.paymentReceipts).toHaveLength(1);
    expect(exported.data.settings?.userId).toBe(user.id);
    const text = JSON.stringify(exported);
    expect(text).not.toContain(passwordHash);
    expect(text).not.toContain("authAccounts");
    expect(text).not.toContain("authSessions");
    expect(text).not.toContain("accessToken");
    expect(text).not.toContain("postgresql://");
    expect((await getSettings(prisma, user.id)).lastDataExportAt).not.toBeNull();
  });

  it("validates password changes, hashes securely, and revokes other sessions", async () => {
    const user = await makeUser();
    const oldPassword = "correct-horse-battery-123";
    const oldHash = await hashPassword(oldPassword);
    const account = await prisma.authAccount.create({ data: { accountId: user.id, providerId: "credential", userId: user.id, password: oldHash } });
    const current = await prisma.authSession.create({ data: { userId: user.id, token: randomBytes(24).toString("hex"), expiresAt: new Date(Date.now() + 3600_000) } });
    const other = await prisma.authSession.create({ data: { userId: user.id, token: randomBytes(24).toString("hex"), expiresAt: new Date(Date.now() + 3600_000) } });

    await expect(changePassword(prisma, user.id, current.id, { currentPassword: "wrong-password-123", newPassword: "new-horse-battery-123", confirmPassword: "new-horse-battery-123" })).rejects.toThrow("Current password is incorrect");
    await expect(changePassword(prisma, user.id, current.id, { currentPassword: oldPassword, newPassword: "short", confirmPassword: "short" })).rejects.toThrow("between 15 and 128");
    await expect(changePassword(prisma, user.id, current.id, { currentPassword: oldPassword, newPassword: "new-horse-battery-123", confirmPassword: "different-battery-123" })).rejects.toThrow("do not match");
    await expect(changePassword(prisma, user.id, current.id, { currentPassword: oldPassword, newPassword: oldPassword, confirmPassword: oldPassword })).rejects.toThrow("different from the current");
    expect(await prisma.authSession.count({ where: { userId: user.id } })).toBe(2);

    const newPassword = "new-horse-battery-123";
    await changePassword(prisma, user.id, current.id, { currentPassword: oldPassword, newPassword, confirmPassword: newPassword });
    const updated = await prisma.authAccount.findUniqueOrThrow({ where: { id: account.id } });
    expect(updated.password).not.toBe(oldHash);
    expect(await verifyPassword({ hash: updated.password!, password: newPassword })).toBe(true);
    expect(await prisma.authSession.findUnique({ where: { id: current.id } })).not.toBeNull();
    expect(await prisma.authSession.findUnique({ where: { id: other.id } })).toBeNull();

    const overview = await getSecurityOverview(prisma, user.id, current.id);
    expect(overview.email).toBe(user.email);
    expect(overview.currentSession).not.toBeNull();
    expect(overview.activeSessionCount).toBe(1);
    expect(JSON.stringify(overview)).not.toContain(current.token);
  });

  it("enforces idle auto logout server-side from the owner's security preference", async () => {
    const user = await makeUser();
    await updateSecurityPreferences(prisma, user.id, { autoLogoutMinutes: 15 });
    const old = new Date("2026-01-01T10:00:00Z");
    const expired = await prisma.authSession.create({ data: { userId: user.id, token: randomBytes(24).toString("hex"), expiresAt: new Date("2099-01-01T00:00:00Z"), updatedAt: old, createdAt: old } });
    expect(await validateSessionActivity(prisma, { session: { id: expired.id, userId: user.id, updatedAt: old, createdAt: old } }, new Date("2026-01-01T10:16:00Z"))).toBe(false);
    expect(await prisma.authSession.findUnique({ where: { id: expired.id } })).toBeNull();

    const recent = new Date("2026-01-02T10:00:00Z");
    const active = await prisma.authSession.create({ data: { userId: user.id, token: randomBytes(24).toString("hex"), expiresAt: new Date("2099-01-01T00:00:00Z"), updatedAt: recent, createdAt: recent } });
    const now = new Date("2026-01-02T10:02:00Z");
    expect(await validateSessionActivity(prisma, { session: { id: active.id, userId: user.id, updatedAt: recent, createdAt: recent } }, now)).toBe(true);
    const touched = await prisma.authSession.findUniqueOrThrow({ where: { id: active.id } });
    expect(touched.updatedAt.toISOString()).toBe(now.toISOString());
  });

  it("keeps existing debts and payments unchanged when preferences change", async () => {
    const user = await makeUser();
    const { debt } = await ledger(user.id, "100", "2099-06-30");
    const beforeDebt = await prisma.debt.findUniqueOrThrow({ where: { id: debt.id } });
    const payment = await createPayment(prisma, user.id, debt.id, paymentInput);
    const beforePayment = await prisma.debtPayment.findUniqueOrThrow({ where: { id: payment.id } });

    await updateDebtPreferences(prisma, user.id, { defaultDebtType: "PAYABLE", defaultInterestType: "ANNUAL", defaultInterestRate: "12", interestCalculationMethod: "SIMPLE", allowOverpayment: false, defaultDueDateDays: 30 });
    await updatePaymentReceiptPreferences(prisma, user.id, { defaultPaymentMethod: "MOBILE_WALLET", receiptPrefix: "INV", autoGenerateReceiptNumber: true, receiptDisplayName: "New Name", receiptContactInformation: "New contact", receiptFooterMessage: "New footer" });

    const afterDebt = await prisma.debt.findUniqueOrThrow({ where: { id: debt.id } });
    expect({ principal: afterDebt.principalAmount.toFixed(), dueDate: afterDebt.dueDate?.toISOString(), interestType: afterDebt.interestType, interestRate: afterDebt.interestRate }).toEqual({ principal: beforeDebt.principalAmount.toFixed(), dueDate: beforeDebt.dueDate?.toISOString(), interestType: "NONE", interestRate: null });
    expect((await getDebt(prisma, user.id, debt.id))?.debtType).toBe("RECEIVABLE");
    const afterPayment = await prisma.debtPayment.findUniqueOrThrow({ where: { id: payment.id } });
    expect({ amount: afterPayment.amount.toFixed(), method: afterPayment.paymentMethod, ref: afterPayment.referenceNumber, date: afterPayment.paymentDate.toISOString() }).toEqual({ amount: beforePayment.amount.toFixed(), method: "CASH", ref: "REF-1", date: beforePayment.paymentDate.toISOString() });
  });

  it("generates unique receipt numbers and keeps historical receipt snapshots unchanged", async () => {
    const user = await makeUser();
    await updatePaymentReceiptPreferences(prisma, user.id, { defaultPaymentMethod: "CASH", receiptPrefix: "PAY", autoGenerateReceiptNumber: true, receiptDisplayName: "Original Name", receiptContactInformation: "Original contact", receiptFooterMessage: "Original footer" });
    const { debt } = await ledger(user.id, "100");
    const first = await createPayment(prisma, user.id, debt.id, paymentInput);
    const receipt = await getReceiptForPayment(prisma, user.id, first.id);
    expect(receipt?.receiptNumber).toMatch(/^PAY-\d{8}-0001$/);
    expect(receipt).toMatchObject({ prefix: "PAY", displayName: "Original Name", contactInformation: "Original contact", footerMessage: "Original footer" });

    await updatePaymentReceiptPreferences(prisma, user.id, { defaultPaymentMethod: "CASH", receiptPrefix: "INV", autoGenerateReceiptNumber: true, receiptDisplayName: "Changed Name", receiptContactInformation: "Changed contact", receiptFooterMessage: "Changed footer" });
    const oldReceipt = await getReceiptForPayment(prisma, user.id, first.id);
    expect(oldReceipt).toMatchObject({ receiptNumber: receipt?.receiptNumber, prefix: "PAY", displayName: "Original Name", contactInformation: "Original contact", footerMessage: "Original footer" });

    const second = await createPayment(prisma, user.id, debt.id, { ...paymentInput, amount: "20" });
    const newReceipt = await getReceiptForPayment(prisma, user.id, second.id);
    expect(newReceipt?.receiptNumber).toMatch(/^INV-\d{8}-0001$/);
    expect(newReceipt?.displayName).toBe("Changed Name");

    await updatePaymentReceiptPreferences(prisma, user.id, { defaultPaymentMethod: "CASH", receiptPrefix: "PAY", autoGenerateReceiptNumber: false, receiptDisplayName: "Original Name", receiptContactInformation: "Original contact", receiptFooterMessage: "Original footer" });
    const third = await createPayment(prisma, user.id, debt.id, { ...paymentInput, amount: "10" });
    expect(await getReceiptForPayment(prisma, user.id, third.id)).toBeNull();
    expect(await prisma.paymentReceipt.count({ where: { userId: user.id } })).toBe(2);
    expect(await prisma.paymentReceipt.count({ where: { userId: user.id, receiptNumber: receipt!.receiptNumber } })).toBe(1);
    expect(await getPayment(prisma, user.id, debt.id, first.id)).not.toBeNull();
  });

  it("allocates unique receipt numbers under concurrent payments", async () => {
    const user = await makeUser();
    const { debt } = await ledger(user.id, "100");
    const results = await Promise.all([
      createPayment(prisma, user.id, debt.id, { ...paymentInput, amount: "30" }),
      createPayment(prisma, user.id, debt.id, { ...paymentInput, amount: "30" }),
    ]);
    const receipts = await prisma.paymentReceipt.findMany({ where: { userId: user.id } });
    expect(receipts).toHaveLength(2);
    expect(new Set(receipts.map((item) => item.receiptNumber)).size).toBe(2);
    for (const result of results) {
      expect(receipts.some((item) => item.paymentId === result.id)).toBe(true);
    }
  });

  it("reports safe application, version, and migration information", async () => {
    const about = await getAboutInfo(prisma);
    expect(about.name).toBe("MyFinance");
    expect(about.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(["Development", "Test", "Production"]).toContain(about.environment);
    expect(about.stack).toContain("Next.js");
    expect(about.migrations?.applied).toBeGreaterThan(0);
    expect(JSON.stringify(about)).not.toContain("postgresql://");
  });
});
