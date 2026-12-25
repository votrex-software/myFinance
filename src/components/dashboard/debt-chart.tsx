"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { formatAccountAmount } from "@/lib/accounts";

export type ChartPoint = { name: string; first: string; second?: string; firstUnits: number; secondUnits?: number };

export function DebtChart({ title, firstLabel, secondLabel, points, currency, line = false }: {
  title: string; firstLabel: string; secondLabel?: string; points: ChartPoint[]; currency?: string; line?: boolean;
}) {
  const nonzero = points.some((point) => point.firstUnits > 0 || (point.secondUnits ?? 0) > 0);
  const exact = (value: string) => currency ? formatAccountAmount(value, currency) : value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return <section className="min-w-0 rounded-2xl border border-border bg-card p-5">
    <h3 className="font-semibold">{title}</h3>
    <p className="mt-1 text-xs text-muted-foreground">Chart height is relative to the largest value shown. Exact values are in the table.</p>
    <div className="mt-3 flex flex-wrap gap-4 text-xs"><span><span className="mr-2 inline-block size-2 rounded-full bg-emerald-700" />{firstLabel}</span>{secondLabel && <span><span className="mr-2 inline-block size-2 rounded-full bg-sky-500" />{secondLabel}</span>}</div>
    {!nonzero ? <p className="flex h-48 items-center justify-center text-sm text-muted-foreground">No data for this view.</p> : <div aria-hidden="true" className="mt-4 h-56 min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        {line ? <LineChart data={points} accessibilityLayer={false}><CartesianGrid stroke="var(--border)" strokeDasharray="3 5" /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis domain={[0, 10000]} hide /><Line type="linear" dataKey="firstUnits" stroke="#047857" dot={false} isAnimationActive={false} />{secondLabel && <Line type="linear" dataKey="secondUnits" stroke="#0ea5e9" dot={false} isAnimationActive={false} />}</LineChart>
          : <BarChart data={points} accessibilityLayer={false}><CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis domain={[0, 10000]} hide /><Bar dataKey="firstUnits" fill="#047857" isAnimationActive={false} />{secondLabel && <Bar dataKey="secondUnits" fill="#0ea5e9" isAnimationActive={false} />}</BarChart>}
      </ResponsiveContainer>
    </div>}
    {points.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer">Exact values</summary><div className="mt-2 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr><th className="p-2">Period / status</th><th className="p-2">{firstLabel}</th>{secondLabel && <th className="p-2">{secondLabel}</th>}</tr></thead><tbody>{points.map((point) => <tr key={point.name} className="border-t"><th scope="row" className="p-2 font-normal">{point.name}</th><td className="p-2 tabular-nums">{exact(point.first)}</td>{secondLabel && <td className="p-2 tabular-nums">{exact(point.second ?? "0")}</td>}</tr>)}</tbody></table></div></details>}
  </section>;
}
