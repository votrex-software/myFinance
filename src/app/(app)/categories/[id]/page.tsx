import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { deleteCategoryAction } from "@/app/(app)/categories/actions";
import { ArchiveCategory } from "@/components/categories/archive-category";
import { CategoryIcon } from "@/components/categories/category-icon";
import { DeleteRecord } from "@/components/delete-record";
import { formatAccountAmount } from "@/lib/accounts";
import { listCategories } from "@/server/categories";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export default function CategoryPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading category…</p>}><CategoryDetails params={params} /></Suspense>;
}

async function CategoryDetails({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [category] = await listCategories(prisma, session.user.id, id);
  if (!category) notFound();
  return (
    <div className="max-w-3xl space-y-7 py-8 sm:py-10">
      <Link href="/categories" className="text-sm text-emerald-700 underline-offset-4 hover:underline dark:text-emerald-400">← All categories</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted"><CategoryIcon name={category.icon} color={category.color} /></span>
          <div className="min-w-0">
            <h1 className="break-words text-3xl font-semibold tracking-tight">{category.name}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{category.type === "EXPENSE" ? "Expense" : "Income"}{category.archivedAt ? " · Archived" : ""}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/categories/${id}/edit`} className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-3 text-sm font-medium hover:bg-muted">Edit category</Link>
          {!category.archivedAt && <ArchiveCategory id={id} />}
          <DeleteRecord action={deleteCategoryAction.bind(null, id)} label="Delete category" confirmation="Delete this category permanently if it has no history? Categories with history will be archived instead." />
        </div>
      </div>
      <section aria-labelledby="spending-heading" className="rounded-2xl border border-border bg-card p-5">
        <h2 id="spending-heading" className="font-semibold">All-time spending</h2>
        <p className="mt-1 text-xs text-muted-foreground">Includes future-dated posted expenses. Voids and transfers are excluded; currencies are not combined.</p>
        {category.spending.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No spending recorded.</p> : (
          <ul className="mt-4 space-y-2">
            {category.spending.map(({ currency, amount }) => <li key={currency} className="break-all text-xl font-semibold tabular-nums">{formatAccountAmount(amount.toFixed(), currency)}</li>)}
          </ul>
        )}
      </section>
      <Link href={`/transactions?category=${id}`} className="inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/80">View transactions</Link>
    </div>
  );
}
