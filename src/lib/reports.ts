import { z } from "zod";
import { currencyPrecision } from "./accounts";
import { paymentMethodSchema } from "./payments";
import { validDate } from "./transactions";

const optionalDate = z.string().refine((value) => !value || validDate(value), "Enter a valid date.").default("");
const page = z.coerce.number().int().min(1).max(1000000).default(1);

export const reportFilterSchema = z.object({
  from: optionalDate,
  to: optionalDate,
  contact: z.union([z.literal(""), z.string().uuid()]).default(""),
  type: z.enum(["", "RECEIVABLE", "PAYABLE"]).default(""),
  status: z.enum(["", "ACTIVE", "PARTIALLY_PAID", "PAID", "OVERDUE"]).default(""),
  method: z.union([z.literal(""), paymentMethodSchema]).default(""),
  currency: z.string().refine((value) => currencyPrecision(value) !== undefined, "Choose a supported currency.").default("MMK"),
  debtPage: page,
  contactPage: page,
  paymentPage: page,
  overduePage: page,
}).refine((value) => !value.from || !value.to || value.from <= value.to, {
  path: ["to"],
  message: "The end date must not precede the start date.",
});

export type ReportFilters = z.infer<typeof reportFilterSchema>;
export const reportKinds = ["summary", "debts", "contacts", "payments", "overdue"] as const;
export type ReportKind = (typeof reportKinds)[number];
export const reportKindSchema = z.enum(reportKinds);
export const reportPageSize = 20;
export const csvRowLimit = 5000;
export const pdfRowLimit = 300;

export function reportQuery(filters: ReportFilters, overrides: Record<string, string> = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, ...overrides })) {
    if (value !== "" && value !== 1) query.set(key, String(value));
  }
  return query.toString();
}

export function reportFilterDescription(filters: ReportFilters, contactName?: string) {
  return [
    `Currency: ${filters.currency}`,
    `Period: ${filters.from || "Beginning"} to ${filters.to || "No end date"}`,
    `Contact: ${filters.contact ? contactName ?? filters.contact : "All"}`,
    `Debt type: ${filters.type || "All"}`,
    `Current status: ${filters.status || "All"}`,
    `Payment method: ${filters.method || "All"}`,
  ];
}
