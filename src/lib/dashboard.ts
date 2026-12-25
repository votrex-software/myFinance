import { z } from "zod";
import { currencyPrecision } from "./accounts";
import { validDate, yangonDate } from "./transactions";

export const dashboardPeriods = ["7d", "30d", "3m", "6m", "year", "all", "custom"] as const;
export type DashboardPeriod = (typeof dashboardPeriods)[number];
export type DashboardRange = { from: string | null; to: string | null };

function subtractDays(date: string, days: number) {
  const result = new Date(`${date}T00:00:00.000Z`);
  result.setUTCDate(result.getUTCDate() - days);
  return result.toISOString().slice(0, 10);
}

function subtractMonths(date: string, months: number) {
  const [year, month, day] = date.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 - months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day, lastDay));
  return first.toISOString().slice(0, 10);
}

export function dashboardRange(period: DashboardPeriod, from: string, to: string, now = new Date()): DashboardRange {
  const today = yangonDate(now);
  if (period === "all") return { from: null, to: null };
  if (period === "custom") {
    if (!validDate(from) || !validDate(to) || from > to) throw new Error("Enter a valid custom date range.");
    return { from, to };
  }
  const start = period === "7d" ? subtractDays(today, 6)
    : period === "30d" ? subtractDays(today, 29)
      : period === "3m" ? subtractMonths(today, 3)
        : period === "6m" ? subtractMonths(today, 6)
          : `${today.slice(0, 4)}-01-01`;
  return { from: start, to: today };
}

const page = z.coerce.number().int().min(1).max(1000000);
export const dashboardFilterSchema = z.object({
  period: z.enum(dashboardPeriods).default("all"),
  currency: z.string().refine((value) => currencyPrecision(value) !== undefined, "Choose a supported currency.").default("MMK"),
  from: z.string().default(""),
  to: z.string().default(""),
  activityPage: page.default(1),
  chartPage: page.default(1),
});

export type DashboardFilters = z.infer<typeof dashboardFilterSchema> & { range: DashboardRange };

export function dashboardFilters(input: unknown, now = new Date()): DashboardFilters {
  const parsed = dashboardFilterSchema.parse(input);
  return { ...parsed, range: dashboardRange(parsed.period, parsed.from, parsed.to, now) };
}

export function dashboardQuery(filters: DashboardFilters, overrides: Record<string, string> = {}) {
  const query = new URLSearchParams({ period: filters.period, currency: filters.currency, ...overrides });
  if (filters.period === "custom") {
    query.set("from", filters.from);
    query.set("to", filters.to);
  }
  return query.toString();
}

export function chartUnits(values: string[], currency: string): number[] {
  const precision = currencyPrecision(currency);
  if (precision === undefined) throw new Error("Unsupported chart currency.");
  const amounts = values.map((value) => {
    const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
    if (!match) throw new Error("Invalid chart amount.");
    const fraction = (match[2] ?? "").replace(/0+$/, "");
    if (fraction.length > precision) throw new Error("Invalid chart amount precision.");
    return BigInt(match[1] + fraction.padEnd(precision, "0"));
  });
  const maximum = amounts.reduce((max, value) => value > max ? value : max, BigInt(0));
  return amounts.map((value) => maximum === BigInt(0) ? 0 : Number(value * BigInt(10000) / maximum));
}
