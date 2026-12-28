import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PaymentForm } from "@/components/payments/payment-form";
import { dateValue } from "@/lib/debts";
import { prisma } from "@/server/db";
import { getPayment } from "@/server/payments";
import { requireSession } from "@/server/require-session";

export default function EditPaymentPage({ params }: { params: Promise<{ id: string; paymentId: string }> }) {
  return <Suspense fallback={<p>Loading payment…</p>}><EditPayment params={params} /></Suspense>;
}

async function EditPayment({ params }: { params: Promise<{ id: string; paymentId: string }> }) {
  const session = await requireSession();
  const { id, paymentId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(paymentId).success) notFound();
  const payment = await getPayment(prisma, session.user.id, id, paymentId);
  if (!payment || payment.voidedAt) notFound();
  const input = {
    id: paymentId, updatedAt: payment.updatedAt.toISOString(), amount: payment.amount.toFixed(),
    paymentDate: dateValue(payment.paymentDate), paymentMethod: payment.paymentMethod,
    transactionId: payment.transactionId ?? "", referenceNumber: payment.referenceNumber ?? "", notes: payment.notes ?? "",
  };
  return <div className="py-8"><h1 className="text-3xl font-semibold">Edit payment</h1><PaymentForm key={JSON.stringify(input)} debtId={id} currency={payment.currency} payment={input} /></div>;
}
