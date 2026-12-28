import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { deleteDebtAction } from "@/app/(app)/debts/actions";
import { DeleteRecord } from "@/components/delete-record";
import { DebtControls } from "@/components/debts/debt-controls";
import { formatAccountAmount } from "@/lib/accounts";
import { dateValue } from "@/lib/debts";
import { paymentMethods, paymentMethodSchema } from "@/lib/payments";
import { validDate } from "@/lib/transactions";
import { prisma } from "@/server/db";
import { getDebt } from "@/server/debts";
import { listPayments } from "@/server/payments";
import { requireSession } from "@/server/require-session";

type SearchParams = { from?: string; to?: string; method?: string };

export default function DebtPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  return <Suspense fallback={<p>Loading debt…</p>}><DebtDetails params={params} searchParams={searchParams} /></Suspense>;
}

async function DebtDetails({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const session = await requireSession();
  const [{ id }, search] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  const debt = await getDebt(prisma, session.user.id, id);
  if (!debt) notFound();
  const principal = formatAccountAmount(debt.principalAmount.toFixed(), debt.currency);
  const from = typeof search.from === "string" ? search.from : "";
  const to = typeof search.to === "string" ? search.to : "";
  const method = typeof search.method === "string" ? search.method : "";
  const parsedMethod = paymentMethodSchema.safeParse(method);
  const invalid = (from && !validDate(from)) || (to && !validDate(to)) || (from && to && from > to) || (method && !parsedMethod.success);
  const payments = invalid ? [] : await listPayments(prisma, session.user.id, id, {
    ...(from ? { from } : {}), ...(to ? { to } : {}), ...(parsedMethod.success ? { method: parsedMethod.data } : {}),
  });
  const progress = debt.progress.toFixed(2);
  return <div className="max-w-3xl space-y-7 py-8">
    <Link href="/debts" className="text-sm underline">← All debts</Link>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="break-words text-3xl font-semibold">{debt.title}</h1><p className="mt-2 text-sm text-muted-foreground">{debt.debtType === "RECEIVABLE" ? "Receivable" : "Payable"} · {debt.status.replaceAll("_", " ")}{debt.status === "OVERDUE" && debt.hasPayment ? " · Partially paid" : ""}{debt.archivedAt ? " · Archived" : ""}</p></div><div className="flex flex-wrap gap-2"><Link href={`/debts/${id}/edit`} className="rounded-lg border px-3 py-2 text-sm">Edit debt</Link>{!debt.archivedAt && <DebtControls id={id} />}<DeleteRecord action={deleteDebtAction.bind(null, id)} label="Delete debt" confirmation="Permanently delete this debt and its principal if it has no payment or reminder history? Debts with history will be archived instead." /></div></div>
    <dl className="space-y-4 rounded-2xl border bg-card p-5 text-sm">
      <div><dt className="text-muted-foreground">Contact</dt><dd><Link className="underline" href={`/contacts/${debt.contactId}`}>{debt.contact.name}</Link></dd></div>
      <div><dt className="text-muted-foreground">Original principal</dt><dd className="break-all text-lg font-semibold">{principal}</dd></div>
      <div><dt className="text-muted-foreground">Applicable interest</dt><dd>{formatAccountAmount("0", debt.currency)}</dd></div>
      <div><dt className="text-muted-foreground">Applicable fees</dt><dd>{formatAccountAmount("0", debt.currency)}</dd></div>
      <div><dt className="text-muted-foreground">Total paid</dt><dd className="break-all text-lg font-semibold">{formatAccountAmount(debt.totalPaid.toFixed(), debt.currency)}</dd></div>
      <div><dt className="text-muted-foreground">Remaining balance</dt><dd className="break-all text-lg font-semibold">{formatAccountAmount(debt.remaining.toFixed(), debt.currency)}</dd></div>
      <div><dt className="text-muted-foreground">Payment progress</dt><dd>{progress}%<div role="progressbar" aria-label="Payment progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(progress)} className="mt-2 h-2 overflow-hidden rounded bg-muted"><div className="h-full bg-emerald-600" style={{ width: `${progress}%` }} /></div></dd></div>
      <div><dt className="text-muted-foreground">Start date</dt><dd>{dateValue(debt.startDate)}</dd></div>
      <div><dt className="text-muted-foreground">Due date</dt><dd>{debt.dueDate ? dateValue(debt.dueDate) : "Not set"}</dd></div>
      <div><dt className="text-muted-foreground">Interest</dt><dd>None</dd></div>
      <div><dt className="text-muted-foreground">Notes</dt><dd className="break-words whitespace-pre-wrap">{debt.notes || "Not set"}</dd></div>
    </dl>
    <p className="text-sm text-muted-foreground">No interest or fees are applied. Future-dated payments count immediately; this ledger does not change account balances.</p>
    <section className="space-y-3" aria-labelledby="reminders-heading"><h2 id="reminders-heading" className="text-xl font-semibold">Reminders</h2><p className="text-sm text-muted-foreground">In-app reminders are scheduled manually and kept in history.</p><div className="flex flex-wrap gap-4 text-sm"><Link className="underline" href={`/reminders?view=all&debtId=${id}`}>View reminders and history</Link>{!debt.isPaid && !debt.archivedAt && <Link className="underline" href={`/reminders/new?debtId=${id}`}>Add reminder</Link>}</div></section>
    <section className="space-y-4" aria-labelledby="history-heading">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="history-heading" className="text-xl font-semibold">Payment history</h2>{!debt.archivedAt && !debt.isPaid && <Link href={`/debts/${id}/payments/new`} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">Record payment</Link>}</div>
      {debt.archivedAt && <p className="text-sm text-muted-foreground">New payments are unavailable for archived debts; existing payments can still be corrected or voided.</p>}
      <form className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-sm">From date<input type="date" name="from" defaultValue={from} className="block h-10 rounded-lg border bg-background px-3" /></label>
        <label className="space-y-1 text-sm">To date<input type="date" name="to" defaultValue={to} className="block h-10 rounded-lg border bg-background px-3" /></label>
        <label className="space-y-1 text-sm">Payment method<select name="method" defaultValue={parsedMethod.success ? method : ""} className="block h-10 rounded-lg border bg-background px-3"><option value="">All methods</option>{Object.entries(paymentMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <button className="h-10 rounded-lg border px-4 text-sm">Filter payments</button>
      </form>
      {invalid && <p role="alert" className="text-sm text-destructive">Enter a valid date range and payment method.</p>}
      {payments.length === 0 ? <p className="rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">No payments found.</p> : <ul className="space-y-3">{payments.map((payment) => <li key={payment.id}><Link href={`/debts/${id}/payments/${payment.id}`} className="block rounded-2xl border bg-card p-4 hover:border-emerald-600"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{formatAccountAmount(payment.amount.toFixed(), payment.currency)}</span><span className="text-sm">{payment.voidedAt ? "Voided" : "Recorded"}</span></div><p className="mt-1 text-sm text-muted-foreground">{dateValue(payment.paymentDate)} · {paymentMethods[payment.paymentMethod]}</p><p className="mt-2 break-words text-sm">Transaction ID: {payment.transactionId || "Not set"}</p><p className="mt-2 break-words text-sm">Reference: {payment.referenceNumber || "Not set"}</p><p className="break-words whitespace-pre-wrap text-sm">Notes: {payment.notes || "Not set"}</p></Link></li>)}</ul>}
    </section>
  </div>;
}
