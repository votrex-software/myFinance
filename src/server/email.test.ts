import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { emailSnapshotSchema, paymentReceiptEmail, senderFromAddress, type EmailSnapshot } from "../lib/email";
import { testDatabaseUrl } from "../../tests/support/test-database";

const mocks = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({ Resend: class { emails = { send: mocks.send }; } }));
import { createContact } from "./contacts";
import { createDebt } from "./debts";
import { createPayment, updatePayment, voidPayment } from "./payments";
import { processOneEmail } from "./email-worker";
import { processResendWebhook } from "./email-webhook";
import { retryPaymentEmail } from "./email-history";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
let userId = "", debtId = "";
const payment = { amount: "30", paymentDate: "2020-01-01", paymentMethod: "CASH" as const, transactionId: "", referenceNumber: "", notes: "" };

beforeEach(async () => {
  if (await prisma.user.count()) throw new Error("The disposable test database must not contain a user.");
  vi.stubEnv("EMAIL_ENABLED", "true");
  vi.stubEnv("EMAIL_FROM", "receipts@example.invalid");
  vi.stubEnv("EMAIL_REPLY_TO", "");
  vi.stubEnv("RESEND_API_KEY", "synthetic-test-key");
  mocks.send.mockReset();
  userId = (await prisma.user.create({ data: { email: `${randomUUID()}@example.invalid` } })).id;
  await prisma.userSettings.create({ data: { userId, enablePaymentEmails: true, enableReceivableEmails: true, enablePayableEmails: true } });
  const contact = await createContact(prisma, userId, { name: "Test", contactType: "PERSONAL", phoneNumber: "", email: "contact@example.invalid", address: "", notes: "" });
  debtId = (await createDebt(prisma, userId, { contactId: contact.id, debtType: "RECEIVABLE", title: "Test", principalAmount: "100", currency: "MMK", startDate: "2020-01-01", dueDate: "", notes: "" })).id;
});

afterEach(async () => {
  if (userId) {
    await prisma.$transaction(async (tx) => {
      await tx.emailWebhookEvent.deleteMany({});
      await tx.emailAttempt.deleteMany({ where: { email: { userId } } });
      await tx.emailLog.deleteMany({ where: { userId } });
      await tx.authRateLimit.deleteMany({ where: { key: { startsWith: "email-retry:" } } });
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
  userId = "";
  vi.unstubAllEnvs();
});
afterAll(async () => { await prisma.$disconnect(); });

describe("payment email outbox", () => {
  it("creates one job for a committed payment and records provider and webhook status", async () => {
    mocks.send.mockResolvedValue({ data: { id: "synthetic-message" }, error: null });
    const id = randomUUID();
    await createPayment(prisma, userId, debtId, payment, id, true);
    await expect(createPayment(prisma, userId, debtId, payment, id, true)).rejects.toThrow();
    expect(await prisma.emailLog.count({ where: { paymentId: id } })).toBe(1);
    expect(await processOneEmail(prisma)).toBe(true);
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.send.mock.calls[0][1].idempotencyKey).toBe(`payment-receipt/${id}`);
    expect(await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: id } })).toMatchObject({ status: "SENT", providerMessageId: "synthetic-message", attemptCount: 1 });
    const event = { type: "email.delivered", data: { email_id: "synthetic-message" } };
    expect(await processResendWebhook(prisma, "event-1", event)).toBe("processed");
    expect(await processResendWebhook(prisma, "event-1", event)).toBe("duplicate");
    expect(await processResendWebhook(prisma, "event-2", { type: "email.sent", data: event.data })).toBe("processed");
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: id } })).status).toBe("DELIVERED");
    expect(await processResendWebhook(prisma, "event-3", { type: "email.bounced", data: event.data })).toBe("processed");
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: id } })).status).toBe("BOUNCED");
    expect(await processResendWebhook(prisma, "event-4", { type: "other.event", data: {} })).toBe("ignored");
  });

  it("does not create jobs for rejected payments and skips disabled or missing recipients", async () => {
    await expect(createPayment(prisma, userId, debtId, { ...payment, amount: "101" }, undefined, true)).rejects.toThrow();
    expect(await prisma.emailLog.count()).toBe(0);
    vi.stubEnv("EMAIL_ENABLED", "false");
    const first = await createPayment(prisma, userId, debtId, payment, undefined, true);
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: first.id } })).status).toBe("SKIPPED");
    vi.stubEnv("EMAIL_ENABLED", "true");
    const debt = await prisma.debt.findUniqueOrThrow({ where: { id: debtId } });
    await prisma.contact.update({ where: { id: debt.contactId }, data: { email: null } });
    const second = await createPayment(prisma, userId, debtId, payment, undefined, true);
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: second.id } })).errorMessage).toContain("no email");
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("records the transaction ID in the email snapshot and accepts legacy snapshots", async () => {
    mocks.send.mockResolvedValue({ data: { id: "synthetic-txn" }, error: null });
    const record = await createPayment(prisma, userId, debtId, { ...payment, paymentMethod: "BANK_TRANSFER", transactionId: "TXN-42" }, undefined, true);
    const log = await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: record.id } });
    expect(log.snapshot).toMatchObject({ transactionId: "TXN-42" });
    expect(await processOneEmail(prisma)).toBe(true);
    expect(mocks.send.mock.calls[0][0].text).toContain("Transaction ID: TXN-42");
    const legacy = { ...(log.snapshot as Record<string, unknown>) };
    delete legacy.transactionId;
    expect(emailSnapshotSchema.safeParse(legacy)).toMatchObject({ success: true, data: { transactionId: "" } });
  });

  it("snapshots the shared debt balance without counting voided payments", async () => {
    const voided = await createPayment(prisma, userId, debtId, payment);
    await voidPayment(prisma, userId, debtId, voided.id, voided.updatedAt.toISOString(), "");
    const previous = await createPayment(prisma, userId, debtId, payment);
    const current = await createPayment(prisma, userId, debtId, payment, undefined, true);
    const log = await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: current.id } });
    expect(log.snapshot).toMatchObject({ principal: "100", totalPaid: "60", remaining: "40" });
    await voidPayment(prisma, userId, debtId, previous.id, previous.updatedAt.toISOString(), "");
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { id: log.id } })).snapshot).toEqual(log.snapshot);
  });

  it("keeps the payment on provider failure and allows bounded owner-only retry", async () => {
    mocks.send.mockResolvedValue({ data: null, error: { statusCode: 400, name: "validation_error" } });
    const record = await createPayment(prisma, userId, debtId, payment, undefined, true);
    await processOneEmail(prisma);
    const log = await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: record.id } });
    expect(log.status).toBe("FAILED");
    expect(await prisma.debtPayment.findUnique({ where: { id: record.id } })).not.toBeNull();
    await expect(retryPaymentEmail(prisma, randomUUID(), log.id)).rejects.toThrow("not found");
    await retryPaymentEmail(prisma, userId, log.id);
    mocks.send.mockResolvedValue({ data: { id: "retry-success" }, error: null });
    await processOneEmail(prisma);
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { id: log.id } })).status).toBe("SENT");
  });

  it("retries timeouts with the same idempotency key and prevents unsafe late retries", async () => {
    mocks.send.mockRejectedValue(new Error("network timeout"));
    const record = await createPayment(prisma, userId, debtId, payment, undefined, true);
    await processOneEmail(prisma);
    const log = await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: record.id } });
    expect(log.status).toBe("PENDING");
    await prisma.emailLog.update({ where: { id: log.id }, data: { nextAttemptAt: new Date(0), firstAttemptAt: new Date(Date.now() - 24 * 60 * 60 * 1000) } });
    await processOneEmail(prisma);
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { id: log.id } })).status).toBe("UNCERTAIN");
    expect(mocks.send).toHaveBeenCalledOnce();
  });

  it("uses the same key when a transient failure is retried", async () => {
    mocks.send.mockRejectedValueOnce(new Error("network timeout")).mockResolvedValueOnce({ data: { id: "after-retry" }, error: null });
    const record = await createPayment(prisma, userId, debtId, payment, undefined, true);
    await processOneEmail(prisma);
    const log = await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: record.id } });
    await prisma.emailLog.update({ where: { id: log.id }, data: { nextAttemptAt: new Date(0) } });
    await processOneEmail(prisma);
    expect(mocks.send).toHaveBeenCalledTimes(2);
    expect(mocks.send.mock.calls[0][1].idempotencyKey).toBe(mocks.send.mock.calls[1][1].idempotencyKey);
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { id: log.id } })).status).toBe("SENT");
  });

  it("does not duplicate a notification when workers run concurrently", async () => {
    mocks.send.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      return { data: { id: "concurrent-message" }, error: null };
    });
    const record = await createPayment(prisma, userId, debtId, payment, undefined, true);
    await Promise.all([processOneEmail(prisma), processOneEmail(prisma)]);
    expect(mocks.send).toHaveBeenCalledOnce();
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: record.id } })).status).toBe("SENT");
  });

  it("rate-limits repeated manual retry requests", async () => {
    for (let index = 0; index < 3; index++) {
      await expect(retryPaymentEmail(prisma, userId, randomUUID())).rejects.toThrow("not found");
    }
    await expect(retryPaymentEmail(prisma, userId, randomUUID())).rejects.toThrow("Too many");
  });

  it("respects disabled direction settings, invalid recipients, and disabled receipt numbering", async () => {
    await prisma.userSettings.update({ where: { userId }, data: { enableReceivableEmails: false } });
    const first = await createPayment(prisma, userId, debtId, payment, undefined, true);
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: first.id } })).errorMessage).toContain("Receivable");
    const debt = await prisma.debt.findUniqueOrThrow({ where: { id: debtId } });
    await prisma.userSettings.update({ where: { userId }, data: { enableReceivableEmails: true } });
    await prisma.contact.update({ where: { id: debt.contactId }, data: { email: "invalid" } });
    const second = await createPayment(prisma, userId, debtId, payment, undefined, true);
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: second.id } })).errorMessage).toContain("invalid");
    await prisma.userSettings.update({ where: { userId }, data: { autoGenerateReceiptNumber: false } });
    await prisma.contact.update({ where: { id: debt.contactId }, data: { email: "contact@example.invalid" } });
    const third = await createPayment(prisma, userId, debtId, payment, undefined, true);
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: third.id } })).errorMessage).toContain("Receipt numbering");
    await expect(createPayment(prisma, randomUUID(), debtId, payment, undefined, true)).rejects.toThrow("not found");
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("sends a payable confirmation with the correct direction", async () => {
    const debt = await prisma.debt.findUniqueOrThrow({ where: { id: debtId } });
    const payable = await createDebt(prisma, userId, { contactId: debt.contactId, debtType: "PAYABLE", title: "Payable", principalAmount: "100", currency: "MMK", startDate: "2020-01-01", dueDate: "", notes: "" });
    mocks.send.mockResolvedValue({ data: { id: "payable-message" }, error: null });
    await createPayment(prisma, userId, payable.id, payment, undefined, true);
    await processOneEmail(prisma);
    expect(mocks.send.mock.calls[0][0].text).toContain("we owe you");
  });

  it("cancels unsent mail when a payment is edited", async () => {
    const record = await createPayment(prisma, userId, debtId, payment, undefined, true);
    await updatePayment(prisma, userId, debtId, record.id, record.updatedAt.toISOString(), { ...payment, amount: "20" });
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: record.id } })).status).toBe("SKIPPED");
    expect(await processOneEmail(prisma)).toBe(false);
  });

  it("cancels unsent mail when a payment is voided or preferences change", async () => {
    const first = await createPayment(prisma, userId, debtId, payment, undefined, true);
    await voidPayment(prisma, userId, debtId, first.id, first.updatedAt.toISOString(), "");
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: first.id } })).status).toBe("SKIPPED");
    const second = await createPayment(prisma, userId, debtId, payment, undefined, true);
    await prisma.userSettings.update({ where: { userId }, data: { enablePaymentEmails: false } });
    await processOneEmail(prisma);
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: second.id } })).status).toBe("SKIPPED");
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("stops automatic retries when a payment changes after an uncertain attempt", async () => {
    mocks.send.mockRejectedValue(new Error("network timeout"));
    const record = await createPayment(prisma, userId, debtId, payment, undefined, true);
    await processOneEmail(prisma);
    await updatePayment(prisma, userId, debtId, record.id, record.updatedAt.toISOString(), { ...payment, amount: "20" });
    expect((await prisma.emailLog.findUniqueOrThrow({ where: { paymentId: record.id } })).status).toBe("UNCERTAIN");
    expect(await processOneEmail(prisma)).toBe(false);
  });
});

it("escapes dynamic HTML and distinguishes payment directions", () => {
  const base: EmailSnapshot = { contactName: "<script>", debtTitle: "A & B", debtType: "RECEIVABLE", principal: "100", amount: "30", totalPaid: "30", remaining: "70", currency: "MMK", paymentDate: "2020-01-01", paymentMethod: "CASH", transactionId: "", reference: "", notes: "", receiptNumber: "PAY-1", senderName: "Owner", replyTo: "", from: "test@example.invalid", dateFormat: "DD_MM_YYYY" };
  const receivable = paymentReceiptEmail(base);
  expect(receivable.html).toContain("&lt;script&gt;");
  expect(receivable.html).toContain("A &amp; B");
  expect(receivable.text).toContain("70 MMK");
  expect(paymentReceiptEmail({ ...base, debtType: "PAYABLE" }).text).toContain("we owe you");
  expect(senderFromAddress("mail@example.invalid", 'Name "Example"')).toBe('"Name \\"Example\\"" <mail@example.invalid>');
  expect(senderFromAddress("mail@example.invalid", "Bad\nName")).toBe("");
});
