"use client";

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import { createBudgetAction, updateBudgetAction } from "@/app/(app)/budgets/actions";
import { Button } from "@/components/ui/button";

type CategoryOption = { id: string; name: string; archived: boolean };
type BudgetFormValue = {
  id: string;
  categoryId: string;
  amount: string;
  currency: string;
  startDate: string;
  endDate: string;
};
const fieldClass = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:bg-muted";

export function BudgetForm({ categories, defaultCurrency, defaultStartDate, defaultEndDate, budget, requestId }: {
  categories: CategoryOption[];
  defaultCurrency?: string;
  defaultStartDate?: string;
  defaultEndDate?: string;
} & ({ budget: BudgetFormValue; requestId?: never } | { budget?: never; requestId: string })) {
  const formId = useId();
  const [state, action, pending] = useActionState(
    budget ? updateBudgetAction.bind(null, budget.id) : createBudgetAction,
    { error: "" },
  );
  const [categoryId, setCategoryId] = useState(budget?.categoryId ?? categories[0]?.id ?? "");
  const [amount, setAmount] = useState(budget?.amount ?? "");
  const [currency, setCurrency] = useState(budget?.currency ?? defaultCurrency ?? "MMK");
  const [startDate, setStartDate] = useState(budget?.startDate ?? defaultStartDate ?? "");
  const [endDate, setEndDate] = useState(budget?.endDate ?? defaultEndDate ?? "");

  return (
    <form action={action} className="mt-7 max-w-xl space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-7">
      {!budget && <input type="hidden" name="requestId" value={requestId} />}
      <div className="space-y-2">
        <label htmlFor={`${formId}-category`} className="text-sm font-medium">Expense category</label>
        <select id={`${formId}-category`} name="categoryId" value={categoryId} onChange={(event) => setCategoryId(event.target.value)} required className={fieldClass}>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>{category.name}{category.archived ? " · Archived" : ""}</option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">Only non-voided expenses in this category and currency count toward the budget.</p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor={`${formId}-amount`} className="text-sm font-medium">Budget amount ({currency})</label>
          <input id={`${formId}-amount`} name="amount" value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" maxLength={64} required className={fieldClass} />
        </div>
        <div className="space-y-2">
          <label htmlFor={`${formId}-currency`} className="text-sm font-medium">Currency code</label>
          <input id={`${formId}-currency`} name="currency" value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} required maxLength={3} className={fieldClass} aria-describedby={`${formId}-currency-help`} />
          <p id={`${formId}-currency-help`} className="text-xs text-muted-foreground">Use a supported ISO code, such as MMK or USD.</p>
        </div>
        <div className="space-y-2">
          <label htmlFor={`${formId}-start`} className="text-sm font-medium">Start date</label>
          <input id={`${formId}-start`} name="startDate" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} required className={fieldClass} />
        </div>
        <div className="space-y-2">
          <label htmlFor={`${formId}-end`} className="text-sm font-medium">End date</label>
          <input id={`${formId}-end`} name="endDate" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} required className={fieldClass} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Dates are inclusive calendar dates in Asia/Yangon. Future-dated expenses in the range count immediately.</p>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending} className="h-10 px-4">{pending ? "Saving…" : "Save budget"}</Button>
        <Link href="/budgets" className="text-sm text-muted-foreground underline-offset-4 hover:underline">Cancel</Link>
      </div>
    </form>
  );
}
