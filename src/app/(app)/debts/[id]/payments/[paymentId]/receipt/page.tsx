import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PrintButton } from "@/components/settings/print-button";
import { formatAccountAmount } from "@/lib/accounts";
import { dateValue } from "@/lib/debts";
import { paymentMethods } from "@/lib/payments";
import { formatDateValue, formatDateTimeValue } from "@/lib/settings";
import { prisma } from "@/server/db";
import { getDebt } from "@/server/debts";
import { getPayment } from "@/server/payments";
import { getReceiptForPayment } from "@/server/receipts";
import { requireSession } from "@/server/require-session";
import { getSettings } from "@/server/settings";

export default function PaymentReceiptPage({ params }: { params: Promise<{ id: string; paymentId: string }> }) {
  return <Suspense fallback={<p>Loading receipt…</p>}><PaymentReceipt params={params} /></Suspense>;
}

async function PaymentReceipt({ params }: { params: Promise<{ id: string; paymentId: string }> }) {
  const session = await requireSession();
  const { id, paymentId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(paymentId).success) notFound();
  const [debt, payment, receipt, settings] = await Promise.all([
    getDebt(prisma, session.user.id, id),
    getPayment(prisma, session.user.id, id, paymentId),
    getReceiptForPayment(prisma, session.user.id, paymentId),
    getSettings(prisma, session.user.id),
  ]);
  if (!debt || !payment) notFound();
  if (!receipt) return <div className="max-w-3xl space-y-5 py-8">
    <Link href={`/debts/${id}/payments/${paymentId}`} className="text-sm underline">← Payment details</Link>
    <h1 className="text-3xl font-semibold">Receipt</h1>
    <p className="text-sm text-muted-foreground">No receipt number was generated for this payment. Automatic receipt generation can be enabled in Payment &amp; Receipt settings for new payments.</p>
  </div>;
  const displayName = receipt.displayName || "MyFinance";
  return <div className="max-w-3xl space-y-6 py-8">
    <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
      <Link href={`/debts/${id}/payments/${paymentId}`} className="text-sm underline">← Payment details</Link>
      <PrintButton />
    </div>
    <article className="receipt-print-area space-y-6 rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-slate-500 uppercase">Payment receipt</p>
          <h1 className="mt-1 text-2xl font-semibold">{displayName}</h1>
          {receipt.contactInformation && <p className="mt-2 whitespace-pre-line text-xs text-slate-500">{receipt.contactInformation}</p>}
        </div>
        <div className="text-left text-xs text-slate-500 sm:text-right">
          <p className="font-mono text-sm font-semibold text-slate-900">{receipt.receiptNumber}</p>
          <p className="mt-1">Issued {formatDateTimeValue(receipt.issuedAt, settings.dateFormat, settings.timezone)}</p>
          {payment.voidedAt && <p className="mt-1 font-semibold text-red-700">VOIDED</p>}
        </div>
      </header>
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div><dt className="text-slate-500">Received from</dt><dd className="mt-1 font-medium">{debt.contact.name}</dd></div>
        <div><dt className="text-slate-500">Debt</dt><dd className="mt-1 font-medium">{debt.title}</dd></div>
        <div><dt className="text-slate-500">Payment date</dt><dd className="mt-1 font-medium">{formatDateValue(dateValue(payment.paymentDate), settings.dateFormat, settings.timezone)}</dd></div>
        <div><dt className="text-slate-500">Payment method</dt><dd className="mt-1 font-medium">{paymentMethods[payment.paymentMethod]}</dd></div>
        <div><dt className="text-slate-500">Transaction ID</dt><dd className="mt-1 break-words font-medium">{payment.transactionId || "Not set"}</dd></div>
        <div><dt className="text-slate-500">Reference number</dt><dd className="mt-1 break-words font-medium">{payment.referenceNumber || "Not set"}</dd></div>
        <div><dt className="text-slate-500">Debt currency</dt><dd className="mt-1 font-medium">{payment.currency}</dd></div>
      </dl>
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-y border-slate-200 py-4">
        <span className="text-sm text-slate-500">Amount paid</span>
        <span className="text-2xl font-semibold">{formatAccountAmount(payment.amount.toFixed(), payment.currency)}</span>
      </div>
      {receipt.footerMessage && <p className="text-center text-xs text-slate-500">{receipt.footerMessage}</p>}
      {payment.notes && <p className="break-words whitespace-pre-wrap text-xs text-slate-500">Notes: {payment.notes}</p>}
      <p className="text-[11px] text-slate-400">Receipt details are snapshotted when issued. Receipt settings changes do not alter historical receipts.</p>
    </article>
  </div>;
}
