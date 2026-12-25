import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { CategoryIcon } from "@/components/categories/category-icon";
import { formatAccountAmount } from "@/lib/accounts";
import { listCategories, type CategorySummary } from "@/server/categories";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export default function CategoriesPage() {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading categories…</p>}><Categories /></Suspense>;
}

function CategoryGroup({ title, categories }: { title: string; categories: CategorySummary[] }) {
  return (
    <section aria-label={title} className="space-y-4">
      <h2 className="text-lg font-semibold">{title}</h2>
      {categories.length === 0 ? <p className="text-sm text-muted-foreground">No categories yet.</p> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {categories.map((category) => (
            <Link key={category.id} href={`/categories/${category.id}`} className="min-w-0 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-emerald-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted"><CategoryIcon name={category.icon} color={category.color} /></span>
                <div className="min-w-0 flex-1">
                  <h3 className="break-words font-semibold">{category.name}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">{category.type === "EXPENSE" ? "Expense" : "Income"}{category.archivedAt ? " · Archived" : ""}</p>
                </div>
              </div>
              <p className="mt-5 text-xs text-muted-foreground">All-time spending</p>
              {category.spending.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">No spending recorded</p> : (
                <ul className="mt-1 space-y-1">
                  {category.spending.map(({ currency, amount }) => <li key={currency} className="break-all text-sm font-semibold tabular-nums">{formatAccountAmount(amount.toFixed(), currency)}</li>)}
                </ul>
              )}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

async function Categories() {
  const session = await requireSession();
  const categories = await listCategories(prisma, session.user.id);
  return (
    <div className="space-y-8 py-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-emerald-700 uppercase dark:text-emerald-400">Your organization</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Categories</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">All-time spending includes future-dated posted expenses, excludes voids and transfers, and is shown separately per currency.</p>
        </div>
        <Link href="/categories/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80"><Plus aria-hidden="true" className="size-4" /> Add category</Link>
      </div>
      <CategoryGroup title="Expense categories" categories={categories.filter((category) => category.type === "EXPENSE")} />
      <CategoryGroup title="Income categories" categories={categories.filter((category) => category.type === "INCOME")} />
    </div>
  );
}
