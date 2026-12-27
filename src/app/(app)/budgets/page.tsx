import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { deleteBudgetAction } from "@/app/(app)/budgets/actions";
import { DeleteRecord } from "@/components/delete-record";
import { formatAccountAmount } from "@/lib/accounts";
import { budgetProgress } from "@/lib/budgets";
import { dateValue } from "@/lib/debts";
import { listBudgets } from "@/server/budgets";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export default function BudgetsPage() {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading budgets…</p>}><Budgets /></Suspense>;
}

async function Budgets() {
  const session = await requireSession();
  const budgets = await listBudgets(prisma, session.user.id);
  return (
    <div className="space-y-7 py-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-emerald-700 uppercase dark:text-emerald-400">Your plan</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Budgets</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Track spending limits for expense categories. Progress uses non-voided expenses in the selected currency and inclusive Asia/Yangon date range.</p>
        </div>
        <Link href="/budgets/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80"><Plus aria-hidden="true" className="size-4" /> Add budget</Link>
      </div>
      {budgets.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-8">
          <p className="text-sm text-muted-foreground">No budgets found. Create one to track spending for an expense category.</p>
          <Link href="/budgets/new" className="mt-4 inline-flex text-sm font-medium text-emerald-700 underline-offset-4 hover:underline dark:text-emerald-400">Add your first budget</Link>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {budgets.map((budget) => {
            const progress = budgetProgress(budget.spent.toFixed(), budget.amount.toFixed());
            const barWidth = `${Math.min(100, Number(progress.percent))}%`;
            const remaining = progress.remaining.replace(/^-/, "");
            return (
              <li key={budget.id} className="min-w-0 space-y-4 rounded-2xl border bg-card p-5">
                <div className="space-y-1">
                  <h2 className="break-words font-semibold">{budget.categoryName}</h2>
                  <p className="text-xs text-muted-foreground">
                    {budget.categoryArchived ? "Archived category · " : ""}{budget.currency} budget
                  </p>
                </div>
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">Spent</span>
                    <span className="break-all font-semibold tabular-nums">{formatAccountAmount(budget.spent.toFixed(), budget.currency)}</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${budget.categoryName} budget progress`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.min(100, Math.floor(Number(progress.percent)))}
                    aria-valuetext={`${progress.percent}% of ${formatAccountAmount(budget.amount.toFixed(), budget.currency)}`}
                    className="h-2 overflow-hidden rounded-full bg-muted"
                  >
                    <div className={`h-full rounded-full ${progress.over ? "bg-destructive" : "bg-emerald-600 dark:bg-emerald-500"}`} style={{ width: barWidth }} />
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span className={progress.over ? "font-medium text-destructive" : "text-muted-foreground"}>
                      {progress.over ? "Over budget by" : "Remaining"} {formatAccountAmount(remaining, budget.currency)}
                    </span>
                    <span className="font-medium tabular-nums">{progress.percent}%</span>
                  </div>
                </div>
                <dl className="space-y-1 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted-foreground">Budget</dt>
                    <dd className="break-all font-semibold tabular-nums">{formatAccountAmount(budget.amount.toFixed(), budget.currency)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted-foreground">Period</dt>
                    <dd className="text-right text-xs text-muted-foreground">{dateValue(budget.startDate)} to {dateValue(budget.endDate)}</dd>
                  </div>
                </dl>
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/budgets/${budget.id}/edit`} className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-3 text-sm font-medium hover:bg-muted">Edit budget</Link>
                  <DeleteRecord action={deleteBudgetAction.bind(null, budget.id)} label="Delete budget" confirmation="Permanently delete this budget? This cannot be undone." />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
