import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { DebtList } from "@/components/debts/debt-list";
import { currencyPrecision } from "@/lib/accounts";
import { validDate } from "@/lib/transactions";
import { prisma } from "@/server/db";
import { listDebts } from "@/server/debts";
import { requireSession } from "@/server/require-session";

type SearchParams = Record<string, string | string[] | undefined>;

const querySchema = z.object({
  filter: z.enum(["ALL", "RECEIVABLE", "PAYABLE", "ACTIVE", "PAID", "OVERDUE"]).default("ALL"),
  scope: z.enum(["lent", "borrowed", "receivableOutstanding", "payableOutstanding", "received", "made", "receivableOverdue", "payableOverdue", "paid", "overdue"]).optional(),
  currency: z.string().optional(),
  from: z.string().default(""),
  to: z.string().default(""),
});

export default function DebtsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <Suspense fallback={<p>Loading debts…</p>}><Debts searchParams={searchParams} /></Suspense>;
}

async function Debts({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireSession();
  const parsed = querySchema.safeParse(await searchParams);
  const { filter, scope, currency, from, to } = parsed.success
    ? parsed.data
    : { filter: "ALL" as const, scope: undefined, currency: undefined, from: "", to: "" };
  const scopes = {
    lent: "Money lent in the selected period",
    borrowed: "Money borrowed in the selected period",
    receivableOutstanding: "Current outstanding receivables",
    payableOutstanding: "Current outstanding payables",
    received: "Debts with payments received in the selected period",
    made: "Debts with payments made in the selected period",
    receivableOverdue: "Current overdue receivables",
    payableOverdue: "Current overdue payables",
    paid: "Currently paid debts",
    overdue: "Currently overdue debts",
  } as const;
  const validRange = (!from || validDate(from)) && (!to || validDate(to)) && (!from || !to || from <= to);
  const valid = parsed.success && (scope
    ? !!currency && currencyPrecision(currency) !== undefined && validRange
    : true);
  let filters: NonNullable<Parameters<typeof listDebts>[2]> = filter === "RECEIVABLE" || filter === "PAYABLE" ? { type: filter }
    : filter === "ACTIVE" || filter === "PAID" || filter === "OVERDUE" ? { status: filter } : {};
  if (scope && currency) {
    filters = { currency };
    if (["lent", "receivableOutstanding", "received", "receivableOverdue"].includes(scope)) filters.type = "RECEIVABLE";
    if (["borrowed", "payableOutstanding", "made", "payableOverdue"].includes(scope)) filters.type = "PAYABLE";
    if (scope === "lent" || scope === "borrowed") {
      if (from) filters.startFrom = from;
      if (to) filters.startTo = to;
    }
    if (scope === "received" || scope === "made") {
      filters.hasPeriodPayment = true;
      if (from) filters.paymentFrom = from;
      if (to) filters.paymentTo = to;
    }
    if (scope === "receivableOutstanding" || scope === "payableOutstanding") filters.outstanding = true;
    if (scope === "receivableOverdue" || scope === "payableOverdue" || scope === "overdue") filters.status = "OVERDUE";
    if (scope === "paid") filters.status = "PAID";
  }
  const debts = valid ? await listDebts(prisma, session.user.id, filters) : [];
  return <div className="space-y-7 py-8 sm:py-10">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-semibold">Debts</h1><p className="mt-2 text-sm text-muted-foreground">Archived debts remain in the ledger. Interest is not supported yet.</p></div><Link href="/debts/new" className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">Add debt</Link></div>
    {scope ? <div className="text-sm">{valid && <p>{scopes[scope]} · {currency}{(scope === "lent" || scope === "borrowed" || scope === "received" || scope === "made") && (from || to) ? ` · ${from || "Beginning"} to ${to || "Present"}` : ""}</p>}<Link className="mt-2 inline-block underline" href="/debts">Show all debts</Link></div> : <form className="flex flex-wrap items-end gap-3"><label className="space-y-1 text-sm">Filter debts<select name="filter" defaultValue={valid ? filter : "ALL"} className="block h-10 rounded-lg border bg-background px-3"><option value="ALL">All debts</option><option value="RECEIVABLE">Receivables</option><option value="PAYABLE">Payables</option><option value="ACTIVE">Active</option><option value="PAID">Paid</option><option value="OVERDUE">Overdue</option></select></label><button className="h-10 rounded-lg border px-4 text-sm">Apply filters</button></form>}
    {!valid && <p role="alert" className="text-sm text-destructive">Invalid debt filter.</p>}
    <DebtList debts={debts} />
  </div>;
}
