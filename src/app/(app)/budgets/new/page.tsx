import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Suspense } from "react";
import { BudgetForm } from "@/components/budgets/budget-form";
import { defaultBudgetEndDate } from "@/lib/budgets";
import { yangonDate } from "@/lib/transactions";
import { budgetCategoryOptions } from "@/server/budgets";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { getSettings } from "@/server/settings";

export default function NewBudgetPage() {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading…</p>}><NewBudget /></Suspense>;
}

async function NewBudget() {
  const session = await requireSession();
  const [settings, categories] = await Promise.all([
    getSettings(prisma, session.user.id),
    budgetCategoryOptions(prisma, session.user.id),
  ]);
  const today = yangonDate(new Date());
  return (
    <div className="py-8 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Add budget</h1>
      <p className="mt-2 text-sm text-muted-foreground">Set a spending limit for an expense category and date range.</p>
      {categories.length > 0 ? (
        <BudgetForm
          categories={categories}
          defaultCurrency={settings.defaultCurrency}
          defaultStartDate={today}
          defaultEndDate={defaultBudgetEndDate(today)}
          requestId={randomUUID()}
        />
      ) : (
        <p className="mt-6 text-sm text-muted-foreground">Add an active <Link className="underline" href="/categories/new">expense category</Link> first.</p>
      )}
    </div>
  );
}
