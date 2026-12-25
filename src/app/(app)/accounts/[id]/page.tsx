import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { deleteAccountAction } from "@/app/(app)/accounts/actions";
import { ArchiveAccount } from "@/components/accounts/archive-account";
import { DeleteRecord } from "@/components/delete-record";
import { accountTypes, formatAccountAmount } from "@/lib/accounts";
import { accountHistory, listAccounts } from "@/server/accounts";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

const dateFormatter = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "Asia/Yangon" });

export default function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading account…</p>}><AccountDetails params={params} /></Suspense>;
}

async function AccountDetails({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [account] = await listAccounts(prisma, session.user.id, id);
  if (!account) notFound();
  const transactions = await accountHistory(prisma, session.user.id, id);
  return (
    <div className="space-y-7 py-8 sm:py-10">
      <Link href="/accounts" className="text-sm text-emerald-700 underline-offset-4 hover:underline dark:text-emerald-400">← All accounts</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="break-words text-3xl font-semibold tracking-tight">{account.name}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{accountTypes[account.type]} · {account.currency}{account.archivedAt ? " · Archived" : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/accounts/${id}/edit`} className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-3 text-sm font-medium hover:bg-muted">Edit account</Link>
          {!account.archivedAt && <ArchiveAccount id={id} />}
          <DeleteRecord action={deleteAccountAction.bind(null, id)} label="Delete account" confirmation="Delete this account and its opening balance permanently if it has no history? Accounts with history will be archived instead." />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0 rounded-2xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">Current balance</p>
          <p className="mt-2 break-all text-2xl font-semibold tabular-nums">{formatAccountAmount(account.balance.toFixed(), account.currency)}</p>
        </div>
        <div className="min-w-0 rounded-2xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">Opening balance</p>
          <p className="mt-2 break-all text-2xl font-semibold tabular-nums">{formatAccountAmount(account.openingBalance.toFixed(), account.currency)}</p>
        </div>
      </div>
      <section aria-labelledby="history-heading" className="rounded-2xl border border-border bg-card">
        <div className="border-b border-border p-5">
          <h2 id="history-heading" className="font-semibold">Transaction history</h2>
          <p className="mt-1 text-xs text-muted-foreground">Dates shown in Asia/Yangon. Transfers appear in both accounts.</p>
        </div>
        {transactions.length === 0 ? <p className="p-5 text-sm text-muted-foreground">No transactions for this account yet.</p> : (
          <ul className="divide-y divide-border">
            {transactions.map((transaction) => {
              const incoming = transaction.type === "INCOME" || (transaction.type === "TRANSFER" && transaction.destinationAccountId === id);
              const label = transaction.type === "TRANSFER"
                ? incoming ? `Transfer from ${transaction.account.name}` : `Transfer to ${transaction.destinationAccount?.name ?? "account"}`
                : transaction.type === "INCOME" ? "Income" : "Expense";
              return (
                <li key={transaction.id} className="flex flex-wrap items-start justify-between gap-3 p-5">
                  <div className="min-w-0">
                    <Link href={`/transactions/${transaction.id}`} className="break-words text-sm font-medium underline-offset-4 hover:underline">{transaction.description || label}</Link>
                    <p className="mt-1 break-words text-xs text-muted-foreground">{label} · {dateFormatter.format(transaction.occurredAt)}{transaction.category ? ` · ${transaction.category.name}` : ""}{transaction.voidedAt ? " · Voided" : ""}</p>
                  </div>
                  <p className="break-all text-sm font-semibold tabular-nums">
                    {incoming ? "+" : "−"}{formatAccountAmount(
                      incoming && transaction.type === "TRANSFER" && transaction.destinationAmount
                        ? transaction.destinationAmount.toFixed() : transaction.amount.toFixed(),
                      incoming && transaction.type === "TRANSFER" && transaction.destinationCurrency
                        ? transaction.destinationCurrency : transaction.currency,
                    )}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
