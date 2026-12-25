import Link from "next/link";
import { Suspense } from "react";
import { Plus, Wallet } from "lucide-react";
import { accountTypes, formatAccountAmount } from "@/lib/accounts";
import { listAccounts } from "@/server/accounts";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export default function AccountsPage() {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading accounts…</p>}><Accounts /></Suspense>;
}

async function Accounts() {
  const session = await requireSession();
  const accounts = await listAccounts(prisma, session.user.id);
  return (
    <div className="space-y-7 py-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-emerald-700 uppercase dark:text-emerald-400">Your money</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Accounts</h1>
          <p className="mt-2 text-sm text-muted-foreground">Balances are calculated from opening balances and recorded transactions.</p>
        </div>
        <Link href="/accounts/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80">
          <Plus aria-hidden="true" className="size-4" /> Add account
        </Link>
      </div>
      {accounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-16 text-center">
          <Wallet aria-hidden="true" className="mx-auto size-8 text-muted-foreground" />
          <h2 className="mt-4 font-semibold">No accounts yet</h2>
          <p className="mt-2 text-sm text-muted-foreground">Add an account to start tracking its balance.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {accounts.map((account) => (
            <Link key={account.id} href={`/accounts/${account.id}`} className="min-w-0 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-emerald-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="break-words font-semibold">{account.name}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{accountTypes[account.type]} · {account.currency}</p>
                </div>
                {account.archivedAt && <span className="rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground">Archived</span>}
              </div>
              <p className="mt-6 text-xs text-muted-foreground">Current balance</p>
              <p className="mt-1 break-all text-xl font-semibold tabular-nums">{formatAccountAmount(account.balance.toFixed(), account.currency)}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
