import type { Prisma, PrismaClient } from "../generated/prisma/client";
import { formatReceiptNumber, receiptPeriod } from "../lib/settings";

export async function issueReceipt(tx: Prisma.TransactionClient, userId: string, paymentId: string, now = new Date()) {
  const settings = await tx.userSettings.findUnique({
    where: { userId },
    select: { autoGenerateReceiptNumber: true, receiptPrefix: true, receiptDisplayName: true, receiptContactInformation: true, receiptFooterMessage: true },
  });
  if (settings && !settings.autoGenerateReceiptNumber) return null;
  const existing = await tx.paymentReceipt.findUnique({ where: { paymentId } });
  if (existing) return existing;
  const prefix = settings?.receiptPrefix ?? "PAY";
  const period = receiptPeriod(now);
  const counter = await tx.receiptCounter.upsert({
    where: { userId_prefix_period: { userId, prefix, period } },
    create: { userId, prefix, period, value: 1 },
    update: { value: { increment: 1 } },
    select: { value: true },
  });
  const receiptNumber = formatReceiptNumber(prefix, period, counter.value);
  return tx.paymentReceipt.create({ data: {
    paymentId, userId, receiptNumber, prefix,
    displayName: settings?.receiptDisplayName ?? null,
    contactInformation: settings?.receiptContactInformation ?? null,
    footerMessage: settings?.receiptFooterMessage ?? null,
    issuedAt: now,
  } });
}

export async function getReceiptForPayment(prisma: PrismaClient, userId: string, paymentId: string) {
  return prisma.paymentReceipt.findFirst({ where: { paymentId, userId } });
}
