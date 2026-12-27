import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { BudgetForm } from "@/components/budgets/budget-form";
import { dateValue } from "@/lib/debts";
import { budgetCategoryOptions, listBudgets } from "@/server/budgets";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export default function EditBudgetPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading budget…</p>}><EditBudget params={params} /></Suspense>;
}

async function EditBudget({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const existing = await prisma.budget.findFirst({ where: { id, userId: session.user.id }, select: { categoryId: true } });
  if (!existing) notFound();
  const [[budget], categories] = await Promise.all([
    listBudgets(prisma, session.user.id, id),
    budgetCategoryOptions(prisma, session.user.id, existing.categoryId),
  ]);
  if (!budget) notFound();
  return (
    <div className="py-8 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Edit budget</h1>
      <p className="mt-2 text-sm text-muted-foreground">Update the category, amount, currency, or date range.</p>
      <BudgetForm
        categories={categories}
        budget={{
          id: budget.id,
          categoryId: budget.categoryId,
          amount: budget.amount.toFixed(),
          currency: budget.currency,
          startDate: dateValue(budget.startDate),
          endDate: dateValue(budget.endDate),
        }}
      />
    </div>
  );
}
