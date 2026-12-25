"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatMMK } from "@/lib/currency";
import { expenseBreakdown } from "@/lib/dashboard-mock";

export function ExpenseChart() {
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col xl:flex-row">
      <figure className="relative h-48 w-48 shrink-0">
        <figcaption className="sr-only">Sample expense breakdown for June 2026, totaling 2,750,000 MMK.</figcaption>
        <div aria-hidden="true" className="h-full w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart accessibilityLayer={false}>
              <Pie data={expenseBreakdown} dataKey="amount" nameKey="name" innerRadius={62} outerRadius={85} paddingAngle={3} stroke="none" isAnimationActive={false}>
                {expenseBreakdown.map((item) => <Cell key={item.name} fill={item.color} />)}
              </Pie>
              <Tooltip
                contentStyle={{ backgroundColor: "var(--card)", borderColor: "var(--border)", borderRadius: "10px", fontSize: "12px" }}
                formatter={(value) => typeof value === "number" && Number.isSafeInteger(value) ? formatMMK(BigInt(value)) : "Unavailable"}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[11px] text-muted-foreground">Sample total</span>
          <span className="mt-1 text-sm font-semibold">2.75M MMK</span>
        </div>
      </figure>
      <ul className="w-full flex-1 space-y-3">
        {expenseBreakdown.map(({ name, amount, share, color }) => (
          <li key={name} className="flex items-center gap-2.5 text-xs">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
            <span className="flex-1 text-muted-foreground">{name}<span className="sr-only">: {formatMMK(BigInt(amount))}, </span></span>
            <span className="font-semibold tabular-nums">{share}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
