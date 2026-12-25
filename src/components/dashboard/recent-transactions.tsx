import { ArrowDownLeft, ArrowUpRight, House, ShoppingBasket, TrainFront } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatMMK } from "@/lib/currency";
import { recentTransactions } from "@/lib/dashboard-mock";

const icons = [ArrowDownLeft, ShoppingBasket, House, TrainFront];

export function RecentTransactions() {
  return (
    <Card className="gap-0 rounded-2xl py-0 shadow-[0_2px_12px_rgba(27,50,37,0.025)] ring-border">
      <CardHeader className="flex flex-row items-start justify-between gap-4 px-5 pt-6 sm:px-6">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Recent transactions</h2>
          <p className="mt-1 text-xs text-muted-foreground">An example of your latest activity</p>
        </div>
        <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">Sample</span>
      </CardHeader>
      <CardContent className="px-5 pb-2 sm:px-6">
        <ul className="divide-y divide-border">
          {recentTransactions.map((transaction, index) => {
            const Icon = icons[index];
            const isIncome = transaction.kind === "income";
            return (
              <li key={transaction.name} className="flex items-center gap-3 py-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <Icon aria-hidden="true" className="size-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{transaction.name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{transaction.category} <span aria-hidden="true">·</span> {transaction.date}</p>
                </div>
                <div className={isIncome ? "text-right text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400" : "text-right text-sm font-semibold tabular-nums"}>
                  <span className="sr-only">{isIncome ? "Income: " : "Expense: "}</span>
                  {isIncome ? "+" : "−"}{formatMMK(BigInt(transaction.amount))}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center justify-center gap-1.5 border-t border-border py-4 text-xs text-muted-foreground">
          <ArrowUpRight aria-hidden="true" className="size-3.5" /> Sample activity for illustration only
        </div>
      </CardContent>
    </Card>
  );
}
