import { z } from "zod";
import type { DebtPayment, Prisma } from "../generated/prisma/client";
import { dateValue } from "../lib/debts";
import { paymentReceiptEmail, senderFromAddress, type EmailSnapshot } from "../lib/email";
import { getDebt } from "./debts";

export async function queuePaymentEmail(
  tx: Prisma.TransactionClient,
  userId: string,
  payment: DebtPayment,
  receipt: { receiptNumber: string } | null,
) {
  const debt = await tx.debt.findFirstOrThrow({
    where: { id: payment.debtId, userId },
    include: { contact: true, user: { include: { settings: true } } },
  });
  const settings = debt.user.settings;
  const recipient = debt.contact.email?.trim() ?? "";
  const reason = process.env.EMAIL_ENABLED !== "true" ? "Email delivery is disabled."
    : !settings?.enablePaymentEmails ? "Payment emails are disabled in settings."
      : debt.debtType === "RECEIVABLE" && !settings.enableReceivableEmails ? "Receivable payment emails are disabled."
        : debt.debtType === "PAYABLE" && !settings.enablePayableEmails ? "Payable payment emails are disabled."
          : !receipt ? "Receipt numbering is disabled."
            : !recipient ? "The contact has no email address."
              : !z.email().safeParse(recipient).success ? "The contact email address is invalid."
                : null;
  if (reason || !receipt) {
    await tx.emailLog.create({ data: {
      userId, debtId: debt.id, paymentId: payment.id,
      recipientEmail: recipient || null, receiptNumber: receipt?.receiptNumber,
      status: "SKIPPED", errorMessage: reason,
    } });
    return;
  }
  const balance = await getDebt(tx, userId, debt.id);
  if (!balance) throw new Error("Debt not found while preparing email.");
  const snapshot: EmailSnapshot = {
    contactName: debt.contact.name, debtTitle: debt.title, debtType: debt.debtType,
    principal: debt.principalAmount.toFixed(), amount: payment.amount.toFixed(),
    totalPaid: balance.totalPaid.toFixed(), remaining: balance.remaining.toFixed(),
    currency: debt.currency, paymentDate: dateValue(payment.paymentDate), paymentMethod: payment.paymentMethod,
    transactionId: payment.transactionId ?? "", reference: payment.referenceNumber ?? "", notes: payment.notes ?? "", receiptNumber: receipt.receiptNumber,
    senderName: settings?.emailSenderDisplayName || debt.user.name,
    replyTo: settings?.emailReplyTo || process.env.EMAIL_REPLY_TO || "",
    from: senderFromAddress(process.env.EMAIL_FROM || "", settings?.emailSenderDisplayName),
    dateFormat: settings?.dateFormat ?? "DD_MM_YYYY",
  };
  await tx.emailLog.create({ data: {
    userId, debtId: debt.id, paymentId: payment.id, recipientEmail: recipient,
    receiptNumber: receipt.receiptNumber, subject: paymentReceiptEmail(snapshot).subject, snapshot,
  } });
}

export async function cancelUnsentPaymentEmail(tx: Prisma.TransactionClient, userId: string, paymentId: string) {
  await tx.emailLog.updateMany({
    where: { userId, paymentId, status: { in: ["PENDING", "PROCESSING", "FAILED"] }, providerMessageId: null, attemptCount: 0 },
    data: { status: "SKIPPED", errorMessage: "Payment changed before the notification was sent.", nextAttemptAt: null },
  });
  await tx.emailLog.updateMany({
    where: { userId, paymentId, status: { in: ["PENDING", "PROCESSING", "FAILED"] }, providerMessageId: null, attemptCount: { gt: 0 } },
    data: { status: "UNCERTAIN", errorMessage: "Payment changed after a delivery attempt. Check Resend before taking further action.", nextAttemptAt: null },
  });
}
