import { z } from "zod";
import { currencyPrecision } from "./accounts";

export const transactionTypes = ["INCOME", "EXPENSE", "TRANSFER"] as const;
const decimalPattern = /^\d{1,24}(?:\.\d{1,18})?$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Yangon", year: "numeric", month: "2-digit", day: "2-digit", era: "short",
});

export function yangonDate(date: Date): string {
  const parts = dateFormatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  const year = get("year");
  const month = get("month");
  const day = get("day");
  if (!year || !month || !day || get("era") !== "AD") throw new Error("Unsupported transaction date.");
  return `${year.padStart(4, "0")}-${month}-${day}`;
}

export function validDate(value: string): boolean {
  if (!datePattern.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function localDateKey(date: Date): number {
  const parts = dateFormatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  const year = Number(get("year"));
  const month = Number(get("month"));
  const day = Number(get("day"));
  if (!year || !month || !day) throw new Error("Unable to resolve transaction date.");
  return get("era") === "BC" ? -year * 10000 + month * 100 + day : year * 10000 + month * 100 + day;
}

export function yangonDateBoundary(value: string, nextDay = false): Date {
  if (!validDate(value)) throw new Error("Invalid transaction date.");
  const target = Number(value.replaceAll("-", ""));
  const midpoint = new Date(`${value}T00:00:00.000Z`).getTime();
  let low = midpoint - 2 * 86400000;
  let high = midpoint + 2 * 86400000;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const key = localDateKey(new Date(middle));
    if (nextDay ? key <= target : key < target) low = middle + 1;
    else high = middle;
  }
  if (!nextDay && localDateKey(new Date(low)) !== target) throw new Error("This date does not exist in Asia/Yangon.");
  return new Date(low);
}

export const transactionSchema = z.object({
  type: z.enum(transactionTypes),
  accountId: z.uuid(),
  destinationAccountId: z.union([z.uuid(), z.literal("")]),
  categoryId: z.union([z.uuid(), z.literal("")]),
  amount: z.string().trim().max(64).regex(decimalPattern, "Enter a valid positive amount."),
  exchangeRate: z.string().trim().max(64),
  date: z.string().refine(validDate, "Enter a valid transaction date."),
  description: z.string().trim().max(200, "Description must be at most 200 characters."),
  notes: z.string().trim().max(2000, "Notes must be at most 2000 characters."),
}).superRefine((value, context) => {
  if (value.type === "TRANSFER") {
    if (!value.destinationAccountId || value.destinationAccountId === value.accountId) {
      context.addIssue({ code: "custom", path: ["destinationAccountId"], message: "Choose a different destination account." });
    }
    if (value.categoryId) context.addIssue({ code: "custom", path: ["categoryId"], message: "Transfers cannot have a category." });
  } else if (value.destinationAccountId || value.exchangeRate) {
    context.addIssue({ code: "custom", path: ["destinationAccountId"], message: "Only transfers can have a destination or exchange rate." });
  }
});

export type TransactionInput = z.infer<typeof transactionSchema>;

export function validMoney(value: string, currency: string): boolean {
  const precision = currencyPrecision(currency);
  if (precision === undefined || !decimalPattern.test(value)) return false;
  const fraction = value.split(".")[1] ?? "";
  return fraction.length <= precision && /[1-9]/.test(value);
}

export function validRate(value: string): boolean {
  return decimalPattern.test(value) && /[1-9]/.test(value);
}
