import { ArrowDownLeft, ArrowUpRight, PiggyBank, Wallet } from "lucide-react";
import { ActivityChart } from "@/components/dashboard/activity-chart";
import { ExpenseChart } from "@/components/dashboard/expense-chart";
import { RecentTransactions } from "@/components/dashboard/recent-transactions";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Suspense } from "react";
import { requireSession } from "@/server/require-session";

export default function Home() {
  return (
    <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading dashboard…</p>}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  await requireSession();
  return (
    <div className="space-y-7 py-8 sm:space-y-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-emerald-700 uppercase dark:text-emerald-400">Your overview</p>
          <h1 className="mt-2 text-[1.8rem] font-semibold tracking-tight sm:text-[2rem]">A clearer view of your money.</h1>
          <p className="mt-2 text-sm text-muted-foreground">A little perspective can go a long way.</p>
        </div>
        <div className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
          Preview · Sample data only
        </div>
      </div>

      <section aria-label="Sample financial summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Total balance" amount="12840000" note="Across sample accounts" icon={Wallet} featured />
        <SummaryCard label="Monthly income" amount="4250000" note="Sample income · June 2026" icon={ArrowDownLeft} />
        <SummaryCard label="Monthly expenses" amount="2750000" note="Sample expenses · June 2026" icon={ArrowUpRight} />
        <SummaryCard label="Monthly savings" amount="1500000" note="Sample savings · June 2026" icon={PiggyBank} />
      </section>

      <section aria-label="Sample charts" className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <Card className="gap-0 rounded-2xl py-0 shadow-[0_2px_12px_rgba(27,50,37,0.025)] ring-border">
          <CardHeader className="flex flex-wrap items-start justify-between gap-4 px-5 pt-6 sm:flex-row sm:px-6">
            <div>
              <h2 className="text-base font-semibold tracking-tight">Income vs expense</h2>
              <p className="mt-1 text-xs text-muted-foreground">Sample cash flow in MMK · January–June 2026</p>
            </div>
            <div className="flex gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-2"><span className="size-2 rounded-full bg-[#287c62]" /> Income</span>
              <span className="inline-flex items-center gap-2"><span className="size-2 rounded-full bg-[#b9dccd]" /> Expenses</span>
            </div>
          </CardHeader>
          <CardContent className="px-3 pb-5 pt-5 sm:px-5">
            <ActivityChart />
          </CardContent>
        </Card>
        <Card className="gap-0 rounded-2xl py-0 shadow-[0_2px_12px_rgba(27,50,37,0.025)] ring-border">
          <CardHeader className="px-5 pt-6 sm:px-6">
            <h2 className="text-base font-semibold tracking-tight">Expense breakdown</h2>
            <p className="mt-1 text-xs text-muted-foreground">Sample spending · June 2026</p>
          </CardHeader>
          <CardContent className="flex flex-1 items-center px-5 py-6 sm:px-6">
            <ExpenseChart />
          </CardContent>
        </Card>
      </section>

      <RecentTransactions />
      <p className="text-center text-xs text-muted-foreground">MyFinance preview · All figures and transactions are fictional.</p>
    </div>
  );
}
