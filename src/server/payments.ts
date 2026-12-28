import { Prisma, type DebtPayment, type PrismaClient } from "../generated/prisma/client";
import { databaseDate, dateValue } from "../lib/debts";
import { paymentSchema, type PaymentInput } from "../lib/payments";
import { validMoney } from "../lib/transactions";
import { cancelUnsentPaymentEmail, queuePaymentEmail } from "./email-outbox";
import { issueReceipt } from "./receipts";
import { cancelRemindersIfPaid } from "./reminders";

export class PaymentError extends Error {}

function validated(input: PaymentInput) {
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) throw new PaymentError(parsed.error.issues[0]?.message ?? "Invalid payment.");
  return parsed.data;
}

function snapshot(payment: DebtPayment): Prisma.InputJsonObject {
  return {
    amount: payment.amount.toFixed(), currency: payment.currency,
    paymentDate: dateValue(payment.paymentDate), paymentMethod: payment.paymentMethod,
    transactionId: payment.transactionId, referenceNumber: payment.referenceNumber, notes: payment.notes,
    voidedAt: payment.voidedAt?.toISOString() ?? null, updatedAt: payment.updatedAt.toISOString(),
  };
}

async function lockDebt(tx: Prisma.TransactionClient, userId: string, debtId: string) {
  const rows = await tx.$queryRaw<{ id: string; currency: string; archivedAt: Date | null; interestType: string; interestRate: Prisma.Decimal | null }[]>`
    SELECT "id", "currency", "archivedAt", "interestType", "interestRate"
    FROM "Debt" WHERE "id" = ${debtId}::uuid AND "userId" = ${userId}::uuid FOR UPDATE
  `;
  const debt = rows[0];
  if (!debt) throw new PaymentError("Debt not found.");
  if (debt.interestType !== "NONE" || debt.interestRate !== null) throw new PaymentError("This debt's interest configuration is not supported.");
  return debt;
}

async function available(tx: Prisma.TransactionClient, userId: string, debtId: string, amount: string, excludeId: string | null) {
  const rows = await tx.$queryRaw<{ allowed: boolean }[]>`
    SELECT d."principalAmount" - COALESCE(SUM(p."amount"), 0) >= ${amount}::numeric AS "allowed"
    FROM "Debt" d LEFT JOIN "DebtPayment" p ON p."debtId" = d."id" AND p."userId" = d."userId"
      AND p."voidedAt" IS NULL AND (${excludeId}::uuid IS NULL OR p."id" <> ${excludeId}::uuid)
    WHERE d."id" = ${debtId}::uuid AND d."userId" = ${userId}::uuid
    GROUP BY d."id"
  `;
  if (!rows[0]?.allowed) throw new PaymentError("Payment exceeds the outstanding balance.");
}

async function existingPayment(tx: Prisma.TransactionClient, userId: string, debtId: string, id: string, expectedUpdatedAt: string) {
  const payment = await tx.debtPayment.findFirst({ where: { id, userId, debtId } });
  if (!payment) throw new PaymentError("Payment not found.");
  if (payment.voidedAt) throw new PaymentError("Voided payments cannot be changed.");
  if (payment.updatedAt.toISOString() !== expectedUpdatedAt) throw new PaymentError("This payment changed. Reload it before trying again.");
  return payment;
}

export async function listPayments(prisma: PrismaClient, userId: string, debtId: string, filters: { from?: string; to?: string; method?: PaymentInput["paymentMethod"] } = {}) {
  return prisma.debtPayment.findMany({
    where: {
      userId, debtId,
      ...(filters.from || filters.to ? { paymentDate: { ...(filters.from ? { gte: databaseDate(filters.from) } : {}), ...(filters.to ? { lte: databaseDate(filters.to) } : {}) } } : {}),
      ...(filters.method ? { paymentMethod: filters.method } : {}),
    },
    orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
  });
}

export async function getPayment(prisma: PrismaClient, userId: string, debtId: string, id: string) {
  return prisma.debtPayment.findFirst({
    where: { id, debtId, userId },
    include: { revisions: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] } },
  });
}

export async function createPayment(prisma: PrismaClient, userId: string, debtId: string, input: PaymentInput, id?: string, sendEmail = false) {
  const data = validated(input);
  return prisma.$transaction(async (tx) => {
    const debt = await lockDebt(tx, userId, debtId);
    if (debt.archivedAt) throw new PaymentError("Cannot add a payment to an archived debt.");
    if (!validMoney(data.amount, debt.currency)) throw new PaymentError(`Enter a positive amount with valid ${debt.currency} precision.`);
    await available(tx, userId, debtId, data.amount, null);
    const payment = await tx.debtPayment.create({ data: {
      ...(id ? { id } : {}), debtId, userId, currency: debt.currency, amount: data.amount,
      paymentDate: databaseDate(data.paymentDate), paymentMethod: data.paymentMethod,
      transactionId: data.transactionId || null, referenceNumber: data.referenceNumber || null, notes: data.notes || null,
    } });
    const receipt = await issueReceipt(tx, userId, payment.id);
    if (sendEmail) await queuePaymentEmail(tx, userId, payment, receipt);
    await cancelRemindersIfPaid(tx, userId, debtId);
    return payment;
  });
}

export async function updatePayment(prisma: PrismaClient, userId: string, debtId: string, id: string, expectedUpdatedAt: string, input: PaymentInput) {
  const data = validated(input);
  await prisma.$transaction(async (tx) => {
    const debt = await lockDebt(tx, userId, debtId);
    const payment = await existingPayment(tx, userId, debtId, id, expectedUpdatedAt);
    if (!validMoney(data.amount, debt.currency)) throw new PaymentError(`Enter a positive amount with valid ${debt.currency} precision.`);
    await available(tx, userId, debtId, data.amount, id);
    await tx.debtPaymentRevision.create({ data: { paymentId: id, action: "EDIT", snapshot: snapshot(payment) } });
    await cancelUnsentPaymentEmail(tx, userId, id);
    await tx.debtPayment.update({ where: { id }, data: {
      amount: data.amount, paymentDate: databaseDate(data.paymentDate), paymentMethod: data.paymentMethod,
      transactionId: data.transactionId || null, referenceNumber: data.referenceNumber || null, notes: data.notes || null,
      updatedAt: new Date(Math.max(Date.now(), payment.updatedAt.getTime() + 1)),
    } });
    await cancelRemindersIfPaid(tx, userId, debtId);
  });
}

export async function voidPayment(prisma: PrismaClient, userId: string, debtId: string, id: string, expectedUpdatedAt: string, reason: string) {
  const trimmedReason = reason.trim();
  if (trimmedReason.length > 500) throw new PaymentError("Reason must be at most 500 characters.");
  await prisma.$transaction(async (tx) => {
    await lockDebt(tx, userId, debtId);
    const payment = await existingPayment(tx, userId, debtId, id, expectedUpdatedAt);
    await tx.debtPaymentRevision.create({ data: { paymentId: id, action: "VOID", snapshot: { ...snapshot(payment), voidReason: trimmedReason || null } } });
    await cancelUnsentPaymentEmail(tx, userId, id);
    await tx.debtPayment.update({ where: { id }, data: {
      voidedAt: new Date(), updatedAt: new Date(Math.max(Date.now(), payment.updatedAt.getTime() + 1)),
    } });
  });
}
