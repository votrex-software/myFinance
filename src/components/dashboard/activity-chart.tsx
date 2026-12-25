"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMMK } from "@/lib/currency";
import { monthlyActivity } from "@/lib/dashboard-mock";

const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export function ActivityChart() {
  return (
    <figure>
      <figcaption className="sr-only">
        Sample monthly income and expenses from January to June 2026.
      </figcaption>
      <ul className="sr-only">
        {monthlyActivity.map(({ month, income, expense }) => (
          <li key={month}>{month}: income {formatMMK(BigInt(income))}; expenses {formatMMK(BigInt(expense))}.</li>
        ))}
      </ul>
      <div aria-hidden="true" className="h-[245px] w-full sm:h-[270px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={monthlyActivity} margin={{ top: 10, right: 4, left: -18, bottom: 0 }} barGap={5} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
            <XAxis dataKey="month" axisLine={false} tickLine={false} tickMargin={12} fontSize={12} stroke="var(--muted-foreground)" />
            <YAxis axisLine={false} tickLine={false} tickMargin={8} fontSize={11} stroke="var(--muted-foreground)" tickFormatter={(value: number) => compactNumber.format(value)} />
            <Tooltip
              cursor={{ fill: "var(--muted)", opacity: 0.45 }}
              contentStyle={{ backgroundColor: "var(--card)", borderColor: "var(--border)", borderRadius: "10px", fontSize: "12px" }}
              formatter={(value) => typeof value === "number" && Number.isSafeInteger(value) ? formatMMK(BigInt(value)) : "Unavailable"}
            />
            <Bar dataKey="income" name="Income" fill="#287c62" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            <Bar dataKey="expense" name="Expenses" fill="#b9dccd" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
