import { Suspense } from "react";
import { deleteBudgetAction } from "@/app/(app)/budgets/actions";
import { DeleteRecord } from "@/components/delete-record";
import { formatAccountAmount } from "@/lib/accounts";
import { dateValue } from "@/lib/debts";
import { listBudgets } from "@/server/budgets";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export default function BudgetsPage() {
  return <Suspense fallback={<p className="py-10">Loading budgets…</p>}><Budgets /></Suspense>;
}

async function Budgets() {
  const session = await requireSession();
  const budgets = await listBudgets(prisma, session.user.id);
  return <div className="space-y-7 py-8 sm:py-10">
    <div><h1 className="text-3xl font-semibold">Budgets</h1><p className="mt-2 text-sm text-muted-foreground">Existing budgets are listed here. Creating and editing budgets are not yet available.</p></div>
    {budgets.length === 0 ? <p className="rounded-2xl border border-dashed p-8 text-sm text-muted-foreground">No budgets found.</p> : <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {budgets.map((budget) => <li key={budget.id} className="min-w-0 space-y-3 rounded-2xl border bg-card p-5">
        <h2 className="break-words font-semibold">{budget.category.name}</h2>
        <p className="break-all font-semibold">{formatAccountAmount(budget.amount.toFixed(), budget.currency)}</p>
        <p className="text-sm text-muted-foreground">{dateValue(budget.startDate)} to {dateValue(budget.endDate)}</p>
        <DeleteRecord action={deleteBudgetAction.bind(null, budget.id)} label="Delete budget" confirmation="Permanently delete this budget? This cannot be undone." />
      </li>)}
    </ul>}
  </div>;
}
