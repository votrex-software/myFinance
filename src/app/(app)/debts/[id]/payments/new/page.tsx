import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PaymentForm } from "@/components/payments/payment-form";
import { yangonDate } from "@/lib/transactions";
import { prisma } from "@/server/db";
import { getDebt } from "@/server/debts";
import { requireSession } from "@/server/require-session";
import { getSettings } from "@/server/settings";

export default function NewPaymentPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p>Loading payment form…</p>}><NewPayment params={params} /></Suspense>;
}

async function NewPayment({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const debt = await getDebt(prisma, session.user.id, id);
  if (!debt) notFound();
  const settings = await getSettings(prisma, session.user.id);
  return <div className="py-8"><h1 className="text-3xl font-semibold">Record payment</h1>
    {debt.archivedAt || debt.isPaid ? <p className="mt-6 text-sm">{debt.archivedAt ? "New payments cannot be added to an archived debt." : "This debt is already paid."} <Link href={`/debts/${id}`} className="underline">Return to debt</Link></p> : <PaymentForm debtId={id} currency={debt.currency} today={yangonDate(new Date())} requestId={randomUUID()} defaultPaymentMethod={settings.defaultPaymentMethod} emailEnabled={process.env.EMAIL_ENABLED === "true"} defaultSendEmail={settings.enablePaymentEmails && settings.defaultSendPaymentReceipt && (debt.debtType === "RECEIVABLE" ? settings.enableReceivableEmails : settings.enablePayableEmails)} />}
  </div>;
}
