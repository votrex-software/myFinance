import Link from "next/link";
import { Suspense } from "react";
import { DebtList } from "@/components/debts/debt-list";
import { prisma } from "@/server/db";
import { listDebts } from "@/server/debts";
import { requireSession } from "@/server/require-session";

export default function DebtsPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  return <Suspense fallback={<p>Loading debts…</p>}><Debts searchParams={searchParams} /></Suspense>;
}

async function Debts({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const session = await requireSession();
  const { filter = "ALL" } = await searchParams;
  const valid = ["ALL", "RECEIVABLE", "PAYABLE", "ACTIVE", "PAID", "OVERDUE"].includes(filter);
  const filters: NonNullable<Parameters<typeof listDebts>[2]> = filter === "RECEIVABLE" || filter === "PAYABLE" ? { type: filter }
    : filter === "ACTIVE" || filter === "PAID" || filter === "OVERDUE" ? { status: filter } : {};
  const debts = valid ? await listDebts(prisma, session.user.id, filters) : [];
  return <div className="space-y-7 py-8 sm:py-10">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-semibold">Debts</h1><p className="mt-2 text-sm text-muted-foreground">Archived debts remain in the ledger. Payments and interest are not supported yet.</p></div><Link href="/debts/new" className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">Add debt</Link></div>
    <form className="flex flex-wrap items-end gap-3"><label className="space-y-1 text-sm">Filter debts<select name="filter" defaultValue={valid ? filter : "ALL"} className="block h-10 rounded-lg border bg-background px-3"><option value="ALL">All debts</option><option value="RECEIVABLE">Receivables</option><option value="PAYABLE">Payables</option><option value="ACTIVE">Active</option><option value="PAID">Paid</option><option value="OVERDUE">Overdue</option></select></label><button className="h-10 rounded-lg border px-4 text-sm">Apply filters</button></form>
    {!valid && <p role="alert" className="text-sm text-destructive">Invalid debt filter.</p>}
    <DebtList debts={debts} />
  </div>;
}
