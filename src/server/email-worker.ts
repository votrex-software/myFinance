import { Resend } from "resend";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client";
import { emailSnapshotSchema, paymentReceiptEmail, validFromAddress } from "../lib/email";

const maxAttempts = 5;
const leaseMs = 120_000;
const retryWindowMs = 23 * 60 * 60 * 1000;
let client: Resend | undefined;
let clientKey: string | undefined;

function provider(key: string) {
  if (!client || clientKey !== key) {
    client = new Resend(key);
    clientKey = key;
  }
  return client;
}

async function claim(prisma: PrismaClient) {
  return prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "EmailLog"
      WHERE ("status" = 'PENDING' OR "status" = 'PROCESSING')
        AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= now())
      ORDER BY "createdAt" ASC FOR UPDATE SKIP LOCKED LIMIT 1
    `;
    if (!row) return null;
    const current = await tx.emailLog.findUniqueOrThrow({ where: { id: row.id } });
    const now = new Date();
    if (current.attemptCount >= maxAttempts || (current.firstAttemptAt && now.getTime() - current.firstAttemptAt.getTime() >= retryWindowMs)) {
      await tx.emailLog.update({ where: { id: row.id }, data: {
        status: "UNCERTAIN", errorMessage: "Delivery could not be confirmed. Check Resend before taking further action.", nextAttemptAt: null,
      } });
      return null;
    }
    const updated = await tx.emailLog.update({ where: { id: row.id }, data: {
      status: "PROCESSING", attemptCount: { increment: 1 }, firstAttemptAt: current.firstAttemptAt ?? now,
      nextAttemptAt: new Date(now.getTime() + leaseMs),
    } });
    await tx.emailAttempt.create({ data: { emailId: row.id, number: updated.attemptCount, outcome: "Started" } });
    return { id: updated.id, debtId: updated.debtId, userId: updated.userId, number: updated.attemptCount };
  });
}

export async function processOneEmail(prisma: PrismaClient): Promise<boolean> {
  const job = await claim(prisma);
  if (!job) return false;
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Debt" WHERE "id" = ${job.debtId}::uuid AND "userId" = ${job.userId}::uuid FOR UPDATE`;
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "EmailLog" WHERE "id" = ${job.id}::uuid FOR UPDATE`;
    if (!locked) return;
    await tx.$queryRaw`
      SELECT c."id" FROM "Contact" c
      JOIN "Debt" d ON d."contactId" = c."id" AND d."userId" = c."userId"
      WHERE d."id" = ${job.debtId}::uuid AND d."userId" = ${job.userId}::uuid FOR UPDATE OF c
    `;
    await tx.$queryRaw`SELECT "id" FROM "UserSettings" WHERE "userId" = ${job.userId}::uuid FOR UPDATE`;
    const email = await tx.emailLog.findUniqueOrThrow({
      where: { id: job.id },
      include: { payment: { include: { debt: { include: { contact: true, user: { include: { settings: true } } } } } } },
    });
    if (email.status !== "PROCESSING" || email.attemptCount !== job.number) return;
    const settings = email.payment.debt.user.settings;
    const snapshot = emailSnapshotSchema.safeParse(email.snapshot);
    const validRecipient = !!email.recipientEmail && z.email().safeParse(email.recipientEmail).success;
    const disabled = process.env.EMAIL_ENABLED !== "true" || !settings?.enablePaymentEmails
      || (email.payment.debt.debtType === "RECEIVABLE" ? !settings.enableReceivableEmails : !settings.enablePayableEmails);
    if (disabled || email.payment.voidedAt || email.payment.debt.contact.email?.trim() !== email.recipientEmail) {
      await tx.emailLog.update({ where: { id: job.id }, data: { status: "SKIPPED", errorMessage: "Email settings, recipient, or payment changed before sending.", nextAttemptAt: null } });
      await tx.emailAttempt.update({ where: { emailId_number: { emailId: job.id, number: job.number } }, data: { outcome: "Skipped" } });
      return;
    }
    const key = process.env.RESEND_API_KEY;
    if (!snapshot.success || !validRecipient || !key || !validFromAddress(snapshot.data.from) || (snapshot.data.replyTo && !z.email().safeParse(snapshot.data.replyTo).success)) {
      await tx.emailLog.update({ where: { id: job.id }, data: { status: "FAILED", errorMessage: "Email configuration or recipient is invalid.", failedAt: new Date(), nextAttemptAt: null } });
      await tx.emailAttempt.update({ where: { emailId_number: { emailId: job.id, number: job.number } }, data: { outcome: "Configuration error" } });
      return;
    }
    const message = paymentReceiptEmail(snapshot.data);
    let result: Awaited<ReturnType<Resend["emails"]["send"]>> | undefined;
    try {
      result = await provider(key).emails.send({
        from: snapshot.data.from, to: email.recipientEmail!,
        ...(snapshot.data.replyTo ? { replyTo: snapshot.data.replyTo } : {}),
        ...message,
      }, { idempotencyKey: `payment-receipt/${email.paymentId}`, signal: AbortSignal.timeout(15_000) });
    } catch {
      // The provider may have accepted the request before the connection failed.
    }
    if (result?.data) {
      await tx.emailLog.update({ where: { id: job.id }, data: { status: "SENT", providerMessageId: result.data.id, sentAt: new Date(), errorMessage: null, nextAttemptAt: null } });
      await tx.emailAttempt.update({ where: { emailId_number: { emailId: job.id, number: job.number } }, data: { outcome: "Accepted" } });
      return;
    }
    const statusCode = result?.error?.statusCode;
    const transient = !statusCode || statusCode === 429 || statusCode >= 500 || result?.error?.name === "concurrent_idempotent_requests";
    const retry = transient && job.number < maxAttempts;
    const outcome = transient ? "Provider response was uncertain." : "Provider rejected the email.";
    await tx.emailLog.update({ where: { id: job.id }, data: {
      status: retry ? "PENDING" : transient ? "UNCERTAIN" : "FAILED",
      errorMessage: outcome, failedAt: retry ? null : new Date(),
      nextAttemptAt: retry ? new Date(Date.now() + Math.min(60_000 * 2 ** (job.number - 1), 900_000)) : null,
    } });
    await tx.emailAttempt.update({ where: { emailId_number: { emailId: job.id, number: job.number } }, data: { outcome } });
  }, { timeout: 25_000, maxWait: 10_000 });
  return true;
}
