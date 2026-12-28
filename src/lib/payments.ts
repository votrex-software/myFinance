import { z } from "zod";
import { validDate } from "./transactions";

export const paymentMethods = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank transfer",
  MOBILE_WALLET: "Mobile wallet",
  OTHER: "Other",
} as const;
export const paymentMethodSchema = z.enum(["CASH", "BANK_TRANSFER", "MOBILE_WALLET", "OTHER"]);
export const paymentSchema = z.object({
  amount: z.string().trim().min(1, "Enter a payment amount.").max(64),
  paymentDate: z.string().refine(validDate, "Enter a valid payment date."),
  paymentMethod: paymentMethodSchema,
  transactionId: z.string().trim().max(200, "Transaction ID must be at most 200 characters."),
  referenceNumber: z.string().trim().max(200, "Reference must be at most 200 characters."),
  notes: z.string().trim().max(2000, "Notes must be at most 2000 characters."),
}).superRefine((payment, context) => {
  if ((payment.paymentMethod === "BANK_TRANSFER" || payment.paymentMethod === "MOBILE_WALLET") && !payment.transactionId) {
    context.addIssue({ code: "custom", path: ["transactionId"], message: "Enter the transaction ID for bank transfers and mobile wallet payments." });
  }
});
export type PaymentInput = z.infer<typeof paymentSchema>;

export function transactionIdRequired(method: PaymentInput["paymentMethod"]) {
  return method === "BANK_TRANSFER" || method === "MOBILE_WALLET";
}
