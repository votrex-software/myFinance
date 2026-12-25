import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { DebtControls } from "@/components/debts/debt-controls";
import { formatAccountAmount } from "@/lib/accounts";
import { dateValue } from "@/lib/debts";
import { prisma } from "@/server/db";
import { getDebt } from "@/server/debts";
import { requireSession } from "@/server/require-session";

export default function DebtPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p>Loading debt…</p>}><DebtDetails params={params} /></Suspense>;
}

async function DebtDetails({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const debt = await getDebt(prisma, session.user.id, id);
  if (!debt) notFound();
  const principal = formatAccountAmount(debt.principalAmount.toFixed(), debt.currency);
  return <div className="max-w-3xl space-y-7 py-8">
    <Link href="/debts" className="text-sm underline">← All debts</Link>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="break-words text-3xl font-semibold">{debt.title}</h1><p className="mt-2 text-sm text-muted-foreground">{debt.debtType === "RECEIVABLE" ? "Receivable" : "Payable"} · {debt.status.replaceAll("_", " ")}{debt.archivedAt ? " · Archived" : ""}</p></div><div className="flex flex-wrap gap-2"><Link href={`/debts/${id}/edit`} className="rounded-lg border px-3 py-2 text-sm">Edit debt</Link>{!debt.archivedAt && <DebtControls id={id} />}</div></div>
    <dl className="space-y-4 rounded-2xl border bg-card p-5 text-sm">
      <div><dt className="text-muted-foreground">Contact</dt><dd><Link className="underline" href={`/contacts/${debt.contactId}`}>{debt.contact.name}</Link></dd></div>
      <div><dt className="text-muted-foreground">Original principal</dt><dd className="break-all text-lg font-semibold">{principal}</dd></div>
      <div><dt className="text-muted-foreground">Outstanding principal</dt><dd className="break-all text-lg font-semibold">{principal}</dd></div>
      <div><dt className="text-muted-foreground">Start date</dt><dd>{dateValue(debt.startDate)}</dd></div>
      <div><dt className="text-muted-foreground">Due date</dt><dd>{debt.dueDate ? dateValue(debt.dueDate) : "Not set"}</dd></div>
      <div><dt className="text-muted-foreground">Interest</dt><dd>None</dd></div>
      <div><dt className="text-muted-foreground">Notes</dt><dd className="break-words whitespace-pre-wrap">{debt.notes || "Not set"}</dd></div>
    </dl>
    <p className="text-sm text-muted-foreground">Payments are not available yet. No interest is applied, and this ledger does not change account balances.</p>
  </div>;
}
