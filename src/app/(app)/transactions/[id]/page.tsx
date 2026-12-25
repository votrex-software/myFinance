import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { VoidTransaction } from "@/components/transactions/void-transaction";
import { formatAccountAmount } from "@/lib/accounts";
import { yangonDate } from "@/lib/transactions";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

const historyDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Yangon" });

export default function TransactionPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading transaction…</p>}><TransactionDetails params={params} /></Suspense>;
}

async function TransactionDetails({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const transaction = await prisma.transaction.findFirst({
    where: { id, userId: session.user.id },
    include: {
      account: { select: { name: true } }, destinationAccount: { select: { name: true } },
      category: { select: { name: true } }, revisions: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
    },
  });
  if (!transaction) notFound();
  return (
    <div className="max-w-3xl space-y-7 py-8 sm:py-10">
      <Link href="/transactions" className="text-sm text-emerald-700 underline-offset-4 hover:underline dark:text-emerald-400">← All transactions</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="break-words text-3xl font-semibold tracking-tight">{transaction.description || "Transaction"}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{transaction.type === "TRANSFER" ? "Transfer" : transaction.type === "INCOME" ? "Income" : "Expense"}{transaction.voidedAt ? " · Voided" : " · Posted"}</p>
        </div>
        {!transaction.voidedAt && <Link href={`/transactions/${id}/edit`} className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-muted">Edit transaction</Link>}
      </div>
      <dl className="grid gap-5 rounded-2xl border border-border bg-card p-5 sm:grid-cols-2 sm:p-6">
        <div><dt className="text-sm text-muted-foreground">Amount</dt><dd className="mt-1 break-all text-xl font-semibold">{formatAccountAmount(transaction.amount.toFixed(), transaction.currency)}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Account</dt><dd className="mt-1 break-words text-sm">{transaction.account.name}</dd></div>
        {transaction.destinationAccount && transaction.destinationAmount && transaction.destinationCurrency && (
          <>
            <div><dt className="text-sm text-muted-foreground">Destination amount</dt><dd className="mt-1 break-all text-xl font-semibold">{formatAccountAmount(transaction.destinationAmount.toFixed(), transaction.destinationCurrency)}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Destination account</dt><dd className="mt-1 break-words text-sm">{transaction.destinationAccount.name}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Exchange rate</dt><dd className="mt-1 break-all text-sm">1 {transaction.currency} = {transaction.exchangeRate?.toFixed()} {transaction.destinationCurrency}</dd></div>
          </>
        )}
        <div><dt className="text-sm text-muted-foreground">Date · Asia/Yangon</dt><dd className="mt-1 text-sm">{yangonDate(transaction.occurredAt)}</dd></div>
        {transaction.category && <div><dt className="text-sm text-muted-foreground">Category</dt><dd className="mt-1 break-words text-sm">{transaction.category.name}</dd></div>}
        {transaction.notes && <div className="sm:col-span-2"><dt className="text-sm text-muted-foreground">Notes</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm">{transaction.notes}</dd></div>}
      </dl>
      {!transaction.voidedAt && <VoidTransaction id={id} updatedAt={transaction.updatedAt.toISOString()} />}
      <section aria-labelledby="revision-heading" className="rounded-2xl border border-border bg-card p-5">
        <h2 id="revision-heading" className="font-semibold">Revision history</h2>
        {transaction.revisions.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No previous revisions.</p> : (
          <ul className="mt-4 space-y-3">
            {transaction.revisions.map((revision) => (
              <li key={revision.id}>
                <details>
                  <summary className="cursor-pointer text-sm">{revision.action === "VOID" ? "Voided" : "Edited"} · {historyDate.format(revision.createdAt)}</summary>
                  <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-3 text-xs">{JSON.stringify(revision.snapshot, null, 2)}</pre>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
