import { z } from "zod";
import { validDate, validMoney, yangonDate } from "./transactions";

export const debtTypes = ["RECEIVABLE", "PAYABLE"] as const;
export const debtStatuses = ["ACTIVE", "PARTIALLY_PAID", "PAID", "OVERDUE"] as const;
export type DebtStatus = (typeof debtStatuses)[number];

const debtDetails = {
  title: z.string().trim().min(1, "Enter a debt title.").max(200),
  startDate: z.string().refine(validDate, "Enter a valid start date."),
  dueDate: z.string().refine((value) => !value || validDate(value), "Enter a valid due date."),
  notes: z.string().trim().max(2000),
};

function checkDates(value: { startDate: string; dueDate: string }, context: z.RefinementCtx) {
  if (value.dueDate && validDate(value.startDate) && validDate(value.dueDate) && value.dueDate < value.startDate) {
    context.addIssue({ code: "custom", path: ["dueDate"], message: "Due date cannot be before the start date." });
  }
}

export const debtCreateSchema = z.object({
  ...debtDetails,
  contactId: z.uuid(),
  debtType: z.enum(debtTypes),
  currency: z.string().trim().toUpperCase(),
  principalAmount: z.string().trim().max(64),
  interestType: z.literal("NONE").optional(),
  interestRate: z.literal("").optional(),
}).superRefine((value, context) => {
  checkDates(value, context);
  if (!validMoney(value.principalAmount, value.currency)) {
    context.addIssue({ code: "custom", path: ["principalAmount"], message: "Enter a positive amount with valid currency precision." });
  }
});

export const debtEditSchema = z.object(debtDetails).superRefine(checkDates);
export type DebtCreateInput = z.infer<typeof debtCreateSchema>;
export type DebtEditInput = z.infer<typeof debtEditSchema>;

export function dateValue(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function debtStatus(dueDate: Date | null, hasPayment: boolean, isPaid: boolean, now = new Date()): DebtStatus {
  if (isPaid) return "PAID";
  if (dueDate && dateValue(dueDate) < yangonDate(now)) return "OVERDUE";
  return hasPayment ? "PARTIALLY_PAID" : "ACTIVE";
}

export function databaseDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}
