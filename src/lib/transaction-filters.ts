import { z } from "zod";
import { validDate } from "./transactions";

const optionalDate = z.union([z.literal(""), z.string().refine(validDate, "Enter a valid date.")]).default("");
const optionalId = z.union([z.literal(""), z.uuid()]).default("");

export const transactionFiltersSchema = z.object({
  q: z.string().trim().max(200).default(""),
  account: optionalId,
  category: optionalId,
  from: optionalDate,
  to: optionalDate,
  sort: z.enum(["newest", "oldest"]).default("newest"),
  page: z.coerce.number().int().min(1).max(100000).default(1),
}).refine((value) => !value.from || !value.to || value.from <= value.to, {
  path: ["to"],
  message: "The end date must not be before the start date.",
});

export type TransactionFilters = z.infer<typeof transactionFiltersSchema>;
