import { z } from "zod";
import { currencyPrecision } from "./accounts";
import { validDate, validMoney } from "./transactions";

export const budgetSchema = z.object({
  categoryId: z.uuid("Choose an expense category."),
  amount: z.string().trim().max(64),
  currency: z.string().trim().toUpperCase(),
  startDate: z.string().refine(validDate, "Enter a valid start date."),
  endDate: z.string().refine(validDate, "Enter a valid end date."),
}).superRefine((budget, context) => {
  if (currencyPrecision(budget.currency) === undefined) {
    context.addIssue({ code: "custom", path: ["currency"], message: "Enter a supported ISO currency code." });
  }
  if (!validMoney(budget.amount, budget.currency)) {
    context.addIssue({ code: "custom", path: ["amount"], message: "Enter a positive amount with valid currency precision." });
  }
  if (validDate(budget.startDate) && validDate(budget.endDate) && budget.endDate < budget.startDate) {
    context.addIssue({ code: "custom", path: ["endDate"], message: "End date cannot be before the start date." });
  }
});

export type BudgetInput = z.infer<typeof budgetSchema>;

export function defaultBudgetEndDate(startDate: string) {
  if (!validDate(startDate)) throw new Error("Invalid budget start date.");
  const [year, month] = startDate.split("-").map(Number);
  const end = new Date(0);
  end.setUTCFullYear(year, month, 0);
  return end.toISOString().slice(0, 10);
}

function decimalParts(value: string) {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) throw new Error("Invalid budget amount.");
  return { whole: match[1], fraction: match[2] ?? "" };
}

const TEN = BigInt(10);
const HUNDRED = BigInt(100);
const TEN_THOUSAND = BigInt(10000);

function scaled(value: string, scale: number) {
  const { whole, fraction } = decimalParts(value);
  return BigInt(whole) * TEN ** BigInt(scale) + BigInt(fraction.padEnd(scale, "0") || "0");
}

function scaledDecimal(value: bigint, scale: number) {
  const negative = value < BigInt(0);
  const digits = (negative ? -value : value).toString().padStart(scale + 1, "0");
  const whole = digits.slice(0, digits.length - scale);
  const fraction = scale ? digits.slice(-scale).replace(/0+$/, "") : "";
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

export function budgetProgress(spentValue: string, amountValue: string) {
  const spent = decimalParts(spentValue);
  const amount = decimalParts(amountValue);
  const scale = Math.max(spent.fraction.length, amount.fraction.length);
  const spentUnits = scaled(spentValue, scale);
  const amountUnits = scaled(amountValue, scale);
  if (amountUnits <= BigInt(0)) throw new Error("Budget amount must be positive.");
  const percentHundredths = (spentUnits * TEN_THOUSAND) / amountUnits;
  const percentWhole = percentHundredths / HUNDRED;
  const percentFraction = String(percentHundredths % HUNDRED).padStart(2, "0");
  return {
    over: spentUnits > amountUnits,
    percent: `${percentWhole}.${percentFraction}`,
    remaining: scaledDecimal(amountUnits - spentUnits, scale),
  };
}
