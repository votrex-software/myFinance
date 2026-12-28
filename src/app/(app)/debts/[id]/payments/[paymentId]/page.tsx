import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { VoidPayment } from "@/components/payments/void-payment";
import { formatAccountAmount } from "@/lib/accounts";
import { dateValue } from "@/lib/debts";
import { paymentMethods } from "@/lib/payments";
import { prisma } from "@/server/db";
import { getDebt } from "@/server/debts";
import { getPayment } from "@/server/payments";
import { getReceiptForPayment } from "@/server/receipts";
import { requireSession } from "@/server/require-session";

export default function PaymentPage({ params }: { params: Promise<{ id: string; paymentId: string }> }) {
  return <Suspense fallback={<p>Loading payment…</p>}><PaymentDetails params={params} /></Suspense>;
}

async function PaymentDetails({ params }: { params: Promise<{ id: string; paymentId: string }> }) {
  const session = await requireSession();
  const { id, paymentId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(paymentId).success) notFound();
  const [debt, payment, receipt] = await Promise.all([
    getDebt(prisma, session.user.id, id),
    getPayment(prisma, session.user.id, id, paymentId),
    getReceiptForPayment(prisma, session.user.id, paymentId),
  ]);
  if (!debt || !payment) notFound();
  return <div className="max-w-3xl space-y-7 py-8">
    <Link href={`/debts/${id}`} className="text-sm underline">← Debt and payments</Link>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-3xl font-semibold">Payment details</h1><p className="mt-2 text-sm text-muted-foreground">{debt.title} · {payment.voidedAt ? "Voided" : "Recorded"}</p></div>{!payment.voidedAt && <Link href={`/debts/${id}/payments/${paymentId}/edit`} className="rounded-lg border px-3 py-2 text-sm">Edit payment</Link>}</div>
    <dl className="space-y-4 rounded-2xl border bg-card p-5 text-sm">
      <div><dt className="text-muted-foreground">Amount</dt><dd className="break-all text-lg font-semibold">{formatAccountAmount(payment.amount.toFixed(), payment.currency)}</dd></div>
      <div><dt className="text-muted-foreground">Payment date</dt><dd>{dateValue(payment.paymentDate)}</dd></div>
      <div><dt className="text-muted-foreground">Payment method</dt><dd>{paymentMethods[payment.paymentMethod]}</dd></div>
      <div><dt className="text-muted-foreground">Transaction ID</dt><dd className="break-words">{payment.transactionId || "Not set"}</dd></div>
      <div><dt className="text-muted-foreground">Reference number</dt><dd className="break-words">{payment.referenceNumber || "Not set"}</dd></div>
      <div><dt className="text-muted-foreground">Notes</dt><dd className="break-words whitespace-pre-wrap">{payment.notes || "Not set"}</dd></div>
      <div><dt className="text-muted-foreground">Receipt</dt><dd>{receipt ? <Link href={`/debts/${id}/payments/${paymentId}/receipt`} className="font-mono underline">{receipt.receiptNumber}</Link> : "No receipt generated"}</dd></div>
    </dl>
    {!payment.voidedAt && <VoidPayment debtId={id} id={paymentId} updatedAt={payment.updatedAt.toISOString()} />}
    <section className="space-y-3"><h2 className="text-xl font-semibold">Revision history</h2>{payment.revisions.length === 0 ? <p className="text-sm text-muted-foreground">No revisions yet.</p> : payment.revisions.map((revision) => <details key={revision.id} className="rounded-xl border p-4"><summary className="cursor-pointer text-sm">{revision.action === "EDIT" ? "Edited" : "Voided"} · {revision.createdAt.toISOString()}</summary><pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(revision.snapshot, null, 2)}</pre></details>)}</section>
  </div>;
}
