import Link from "next/link";
import { Suspense } from "react";
import { ArrowDownLeft, ArrowUpRight, CircleAlert, HandCoins, Wallet } from "lucide-react";
import { DebtChart, type ChartPoint } from "@/components/dashboard/debt-chart";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { Prisma } from "@/generated/prisma/client";
import { chartUnits, dashboardFilters, dashboardQuery, type DashboardFilters } from "@/lib/dashboard";
import { yangonDate } from "@/lib/transactions";
import { dashboardActivities, dashboardCurrencies, dashboardMonths, dashboardSummary, type DashboardActivity, type DashboardMonth } from "@/server/dashboard";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

type SearchParams = Record<string, string | string[] | undefined>;

export default function Home({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <Suspense fallback={<p role="status" className="py-10 text-sm text-muted-foreground">Loading dashboard…</p>}><Dashboard searchParams={searchParams} /></Suspense>;
}

function scopedDebtLink(scope: string, filters: DashboardFilters) {
  const query = new URLSearchParams({ scope, currency: filters.currency });
  if (["lent", "borrowed", "received", "made"].includes(scope)) {
    if (filters.range.from) query.set("from", filters.range.from);
    if (filters.range.to) query.set("to", filters.range.to);
  }
  return `/debts?${query}`;
}

function chartPoints(rows: { name: string; first: string; second?: string }[], currency: string): ChartPoint[] {
  const values = rows.flatMap((row) => [row.first, ...(row.second === undefined ? [] : [row.second])]);
  const units = chartUnits(values, currency);
  let index = 0;
  return rows.map((row) => ({ ...row, firstUnits: units[index++], ...(row.second === undefined ? {} : { secondUnits: units[index++] }) }));
}

function monthPoints(months: DashboardMonth[], first: "lent" | "received", second: "borrowed" | "made", currency: string) {
  return chartPoints(months.map((row) => ({ name: row.month, first: row[first], second: row[second] })), currency);
}

function ActivityGroup({ title, description, rows }: { title: string; description?: string; rows: DashboardActivity[] }) {
  return <section className="min-w-0 rounded-2xl border bg-card p-5"><h3 className="font-semibold">{title}</h3>{description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
    {rows.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No activity on this page.</p> : <ul className="mt-4 space-y-3">{rows.map((row) => <li key={`${row.kind}-${row.debtId}-${row.paymentId ?? ""}`} className="min-w-0 text-sm"><Link className="block break-words font-medium underline-offset-4 hover:underline" href={row.paymentId ? `/debts/${row.debtId}/payments/${row.paymentId}` : `/debts/${row.debtId}`}>{row.title}</Link><span className="text-xs text-muted-foreground">{yangonDate(row.eventAt)} · </span><Link className="break-words text-xs underline" href={`/contacts/${row.contactId}`}>{row.contactName}</Link></li>)}</ul>}
  </section>;
}

async function Dashboard({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireSession();
  const now = new Date();
  let filters: DashboardFilters;
  try {
    filters = dashboardFilters(await searchParams, now);
  } catch {
    return <div className="py-10"><h1 className="text-3xl font-semibold">Debt dashboard</h1><p role="alert" className="mt-4 text-destructive">Invalid dashboard filters. Select a valid currency, date range, and page.</p><Link href="/" className="mt-4 inline-block underline">Reset filters</Link></div>;
  }
  let data;
  try {
    data = await prisma.$transaction(async (tx) => {
      const [currencies, summary, months, activities] = await Promise.all([
        dashboardCurrencies(tx, session.user.id),
        dashboardSummary(tx, session.user.id, filters, now),
        dashboardMonths(tx, session.user.id, filters),
        dashboardActivities(tx, session.user.id, filters, now),
      ]);
      return { currencies, summary, months, activities };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  } catch {
    console.error("Dashboard data could not be loaded.");
    return <div className="py-10"><h1 className="text-3xl font-semibold">Debt dashboard</h1><p role="alert" className="mt-4 text-destructive">Unable to load dashboard data. Please try again.</p><Link href="/" className="mt-4 inline-block underline">Retry dashboard</Link></div>;
  }
  const { summary, months, activities } = data;
  const currencies = [...new Set([...data.currencies, filters.currency])];
  const cards = [
    { label: "Total Receivable", value: summary.lent, scope: "lent", note: "Original principal · selected period", icon: ArrowDownLeft },
    { label: "Total Payable", value: summary.borrowed, scope: "borrowed", note: "Original principal · selected period", icon: ArrowUpRight },
    { label: "Total Receivable Outstanding", value: summary.receivableOutstanding, scope: "receivableOutstanding", note: "Current balance · all dates", icon: HandCoins },
    { label: "Total Payable Outstanding", value: summary.payableOutstanding, scope: "payableOutstanding", note: "Current balance · all dates", icon: Wallet },
    { label: "Total Payments Received", value: summary.received, scope: "received", note: "Valid payments · selected period", icon: ArrowDownLeft },
    { label: "Total Payments Made", value: summary.made, scope: "made", note: "Valid payments · selected period", icon: ArrowUpRight },
    { label: "Total Overdue Receivables", value: summary.receivableOverdue, scope: "receivableOverdue", note: "Current outstanding · all dates", icon: CircleAlert },
    { label: "Total Overdue Payables", value: summary.payableOverdue, scope: "payableOverdue", note: "Current outstanding · all dates", icon: CircleAlert },
  ];
  const overview = [
    { label: "Money I Lent", count: summary.lentCount, scope: "lent", note: "Debts started in period" },
    { label: "Money I Borrowed", count: summary.borrowedCount, scope: "borrowed", note: "Debts started in period" },
    { label: "Outstanding Receivables", count: summary.receivableOutstandingCount, scope: "receivableOutstanding", note: "Current debts" },
    { label: "Outstanding Payables", count: summary.payableOutstandingCount, scope: "payableOutstanding", note: "Current debts" },
    { label: "Fully Paid Debts", count: summary.paidCount, scope: "paid", note: "Current debts" },
    { label: "Overdue Debts", count: summary.overdueCount, scope: "overdue", note: "Current debts" },
  ];
  const outstanding = chartPoints([
    { name: "Receivables", first: summary.receivableOutstanding },
    { name: "Payables", first: summary.payableOutstanding },
  ], filters.currency);
  const statuses = chartPoints([
    { name: "Active", first: summary.activeCount }, { name: "Partially paid", first: summary.partiallyPaidCount },
    { name: "Paid", first: summary.paidCount }, { name: "Overdue", first: summary.overdueCount },
  ], "MMK");
  return <div className="space-y-8 py-8 sm:py-10">
    <div><p className="text-xs font-semibold tracking-widest text-emerald-700 uppercase dark:text-emerald-400">Your overview</p><h1 className="mt-2 text-3xl font-semibold">Debt dashboard</h1><p className="mt-2 text-sm text-muted-foreground">Actual ledger data · {filters.currency} · Asia/Yangon</p></div>
    <nav aria-label="Reminder shortcuts" className="flex flex-wrap gap-3 text-sm"><Link className="rounded-lg border bg-card px-3 py-2" href="/reminders">Upcoming reminders</Link><Link className="rounded-lg border bg-card px-3 py-2" href="/due-dates?filter=overdue">Overdue debts</Link><Link className="rounded-lg border bg-card px-3 py-2" href="/due-dates?filter=today">Due today</Link><Link className="rounded-lg border bg-card px-3 py-2" href="/notifications">Notification center</Link></nav>
    <form className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4">
      <label className="space-y-1 text-sm">Time period<select name="period" defaultValue={filters.period} className="block h-10 rounded-lg border bg-background px-3"><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="3m">Last 3 months</option><option value="6m">Last 6 months</option><option value="year">This year</option><option value="all">All time</option><option value="custom">Custom date range</option></select></label>
      <label className="space-y-1 text-sm">Currency<select name="currency" defaultValue={filters.currency} className="block h-10 rounded-lg border bg-background px-3">{currencies.map((currency) => <option key={currency} value={currency}>{currency}</option>)}</select></label>
      <label className="space-y-1 text-sm">Custom from<input type="date" name="from" defaultValue={filters.from} className="block h-10 rounded-lg border bg-background px-3" /></label>
      <label className="space-y-1 text-sm">Custom to<input type="date" name="to" defaultValue={filters.to} className="block h-10 rounded-lg border bg-background px-3" /></label>
      <button className="h-10 rounded-lg bg-primary px-4 text-sm text-primary-foreground">Apply filters</button>
      <p className="w-full text-xs text-muted-foreground">Custom dates apply only to the custom range. Period totals use debt start dates and payment dates; balances and statuses are current across all dates.</p>
    </form>
    <section aria-label="Debt summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map((card) => <Link key={card.scope} href={scopedDebtLink(card.scope, filters)} className="min-w-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"><SummaryCard label={card.label} amount={card.value} note={card.note} icon={card.icon} currency={filters.currency} /></Link>)}</section>
    <section className="space-y-4"><h2 className="text-xl font-semibold">Debt overview</h2><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{overview.map((item) => <Link key={item.scope} href={scopedDebtLink(item.scope, filters)} className="rounded-xl border bg-card p-4 hover:border-emerald-600"><h3 className="font-medium">{item.label}</h3><p className="mt-2 text-lg font-semibold">{item.count}</p><p className="text-xs text-muted-foreground">{item.note}</p></Link>)}</div></section>
    <section className="space-y-4"><h2 className="text-xl font-semibold">Debt analytics</h2><p className="text-sm text-muted-foreground">Monthly charts show only months with activity. All-time and custom ranges may include future-dated entries. Archived debts are included.</p>
      <div className="grid gap-4 xl:grid-cols-2">
        <DebtChart title="Monthly money lent vs borrowed" firstLabel="Lent" secondLabel="Borrowed" points={monthPoints(months.rows, "lent", "borrowed", filters.currency)} currency={filters.currency} />
        <DebtChart title="Monthly payments received vs made" firstLabel="Received" secondLabel="Made" points={monthPoints(months.rows, "received", "made", filters.currency)} currency={filters.currency} />
        <DebtChart title="Outstanding receivables vs payables" firstLabel="Outstanding" points={outstanding} currency={filters.currency} />
        <DebtChart title="Debt status distribution" firstLabel="Debts" points={statuses} />
        <DebtChart title="Payment trends over time" firstLabel="Received" secondLabel="Made" points={monthPoints(months.rows, "received", "made", filters.currency)} currency={filters.currency} line />
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm"><span>Monthly activity page {filters.chartPage} · up to 24 active months</span>{filters.chartPage > 1 && <Link className="underline" href={`/?${dashboardQuery(filters, { chartPage: String(filters.chartPage - 1), activityPage: String(filters.activityPage) })}`}>Newer months</Link>}{months.hasNext && <Link className="underline" href={`/?${dashboardQuery(filters, { chartPage: String(filters.chartPage + 1), activityPage: String(filters.activityPage) })}`}>Older months</Link>}</div>
      <p className="text-xs text-muted-foreground">Statuses are current: paid takes precedence, then overdue. Overdue partially paid debts appear only in overdue.</p>
    </section>
    <section className="space-y-4"><h2 className="text-xl font-semibold">Recent activities</h2><p className="text-sm text-muted-foreground">Activity dates use Asia/Yangon. Upcoming due dates show all future dates regardless of the period filter.</p><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <ActivityGroup title="Recently created debts" rows={activities.groups.created} />
      <ActivityGroup title="Recently recorded payments" rows={activities.groups.payment} />
      <ActivityGroup title="Recently updated debts" description="Last modified time may be the creation or archive time." rows={activities.groups.updated} />
      <ActivityGroup title="Upcoming due dates" rows={activities.groups.due} />
      <ActivityGroup title="Recently paid debts" description="Currently paid, sorted by latest valid payment change; this is not necessarily the date paid." rows={activities.groups.paid} />
    </div><div className="flex flex-wrap items-center gap-4 text-sm"><span>Activity page {filters.activityPage} · up to 5 entries per section</span>{filters.activityPage > 1 && <Link className="underline" href={`/?${dashboardQuery(filters, { activityPage: String(filters.activityPage - 1), chartPage: String(filters.chartPage) })}`}>Previous activity</Link>}{activities.hasNext && <Link className="underline" href={`/?${dashboardQuery(filters, { activityPage: String(filters.activityPage + 1), chartPage: String(filters.chartPage) })}`}>Next activity</Link>}</div></section>
  </div>;
}
