import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { formatAccountAmount } from "@/lib/accounts";
import { transactionFiltersSchema, type TransactionFilters } from "@/lib/transaction-filters";
import { yangonDate } from "@/lib/transactions";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { listTransactions, transactionOptions, transactionPageSize } from "@/server/transaction-query";

type SearchParams = Record<string, string | string[] | undefined>;
const fieldClass = "mt-2 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring";

export default function TransactionsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading transactions…</p>}><Transactions searchParams={searchParams} /></Suspense>;
}

function pageLink(filters: TransactionFilters, page: number) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, page })) {
    if (value !== "") query.set(key, String(value));
  }
  return `/transactions?${query.toString()}`;
}

async function Transactions({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireSession();
  const query = await searchParams;
  const parsed = transactionFiltersSchema.safeParse(query);
  if (!parsed.success) {
    return <div className="py-10"><p role="alert" className="text-sm text-destructive">{parsed.error.issues[0]?.message ?? "Invalid transaction filters."}</p><Link className="mt-4 inline-block underline" href="/transactions">Reset filters</Link></div>;
  }
  const filters = parsed.data;
  const [results, options] = await Promise.all([
    listTransactions(prisma, session.user.id, filters),
    transactionOptions(prisma, session.user.id),
  ]);
  const pages = Math.max(1, Math.ceil(results.count / transactionPageSize));
  return (
    <div className="space-y-7 py-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-emerald-700 uppercase dark:text-emerald-400">Your activity</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Transactions</h1>
          <p className="mt-2 text-sm text-muted-foreground">Search and review income, expenses, and transfers.</p>
        </div>
        <Link href="/transactions/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80"><Plus aria-hidden="true" className="size-4" /> Add transaction</Link>
      </div>
      <form className="grid gap-4 rounded-2xl border border-border bg-card p-5 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-medium">Search description or notes<input className={fieldClass} name="q" defaultValue={filters.q} maxLength={200} /></label>
        <label className="text-sm font-medium">Account<select className={fieldClass} name="account" defaultValue={filters.account}>
          <option value="">All accounts</option>{options.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}{account.archived ? " · Archived" : ""}</option>)}
        </select></label>
        <label className="text-sm font-medium">Category<select className={fieldClass} name="category" defaultValue={filters.category}>
          <option value="">All categories</option>{options.categories.map((category) => <option key={category.id} value={category.id}>{category.name}{category.archived ? " · Archived" : ""}</option>)}
        </select></label>
        <label className="text-sm font-medium">From date<input className={fieldClass} name="from" type="date" defaultValue={filters.from} /></label>
        <label className="text-sm font-medium">To date<input className={fieldClass} name="to" type="date" defaultValue={filters.to} /></label>
        <label className="text-sm font-medium">Sort by date<select className={fieldClass} name="sort" defaultValue={filters.sort}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
        </select></label>
        <div className="flex items-center gap-4">
          <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/80">Apply filters</button>
          <Link href="/transactions" className="text-sm text-muted-foreground underline-offset-4 hover:underline">Reset</Link>
        </div>
      </form>
      <section aria-label="Transaction results" className="rounded-2xl border border-border bg-card">
        <div className="border-b border-border p-5 text-sm text-muted-foreground">{results.count} {results.count === 1 ? "transaction" : "transactions"} · Dates in Asia/Yangon</div>
        {results.transactions.length === 0 ? <p className="p-5 text-sm text-muted-foreground">No transactions found.</p> : (
          <ul className="divide-y divide-border">
            {results.transactions.map((transaction) => (
              <li key={transaction.id}>
                <Link href={`/transactions/${transaction.id}`} className="flex flex-wrap items-start justify-between gap-3 p-5 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium">{transaction.description || (transaction.type === "TRANSFER" ? "Transfer" : transaction.type === "INCOME" ? "Income" : "Expense")}</p>
                    <p className="mt-1 break-words text-xs text-muted-foreground">
                      {yangonDate(transaction.occurredAt)} · {transaction.account.name}
                      {transaction.destinationAccount ? ` → ${transaction.destinationAccount.name}` : ""}
                      {transaction.category ? ` · ${transaction.category.name}` : ""}{transaction.voidedAt ? " · Voided" : ""}
                    </p>
                  </div>
                  <div className="text-right text-sm font-semibold tabular-nums">
                    <p className="break-all">{transaction.type === "INCOME" ? "+" : "−"}{formatAccountAmount(transaction.amount.toFixed(), transaction.currency)}</p>
                    {transaction.type === "TRANSFER" && transaction.destinationAmount && transaction.destinationCurrency && <p className="mt-1 break-all text-xs text-muted-foreground">+{formatAccountAmount(transaction.destinationAmount.toFixed(), transaction.destinationCurrency)}</p>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <nav aria-label="Transaction pages" className="flex items-center gap-4 text-sm">
        {filters.page > 1 && <Link className="underline" href={pageLink(filters, filters.page - 1)}>Previous</Link>}
        <span>Page {filters.page} of {pages}</span>
        {filters.page < pages && <Link className="underline" href={pageLink(filters, filters.page + 1)}>Next</Link>}
      </nav>
    </div>
  );
}
