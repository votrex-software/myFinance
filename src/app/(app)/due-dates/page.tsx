import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { DebtList } from "@/components/debts/debt-list";
import { dateValue } from "@/lib/debts";
import { yangonDate } from "@/lib/transactions";
import { listDebts } from "@/server/debts";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

type SearchParams = Record<string, string | string[] | undefined>;
const schema = z.object({ filter: z.enum(["upcoming", "today", "overdue", "none"]).default("upcoming") });

export default function DueDatesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <Suspense fallback={<p className="py-10">Loading due dates…</p>}><DueDates searchParams={searchParams} /></Suspense>;
}

async function DueDates({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireSession();
  const query = schema.safeParse(await searchParams);
  if (!query.success) return <p role="alert" className="py-10 text-destructive">Invalid due-date filter.</p>;
  const today = yangonDate(new Date());
  const debts = (await listDebts(prisma, session.user.id)).filter((debt) => {
    if (debt.isPaid) return false;
    const due = debt.dueDate ? dateValue(debt.dueDate) : null;
    if (query.data.filter === "none") return due === null;
    if (!due) return false;
    if (query.data.filter === "today") return due === today;
    return query.data.filter === "overdue" ? due < today : due > today;
  }).sort((a, b) => (a.dueDate?.getTime() ?? 0) - (b.dueDate?.getTime() ?? 0));
  return <div className="space-y-7 py-8">
    <div><h1 className="text-3xl font-semibold">Debt due dates</h1><p className="mt-2 text-sm text-muted-foreground">Outstanding debts only · Asia/Yangon. Archived debts remain included.</p></div>
    <nav aria-label="Due date views" className="flex flex-wrap gap-4 text-sm">{([["upcoming", "Upcoming"], ["today", "Due today"], ["overdue", "Overdue"], ["none", "No due date"]] as const).map(([key, label]) => <Link key={key} href={`/due-dates?filter=${key}`} aria-current={query.data.filter === key ? "page" : undefined} className={query.data.filter === key ? "font-semibold underline" : "underline"}>{label}</Link>)}</nav>
    <DebtList debts={debts} />
  </div>;
}
