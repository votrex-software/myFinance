import { z } from "zod";
import { validDate } from "./transactions";

export const reminderTypes = ["BEFORE_DUE_DATE", "ON_DUE_DATE", "OVERDUE", "CUSTOM"] as const;
export const reminderLabels: Record<(typeof reminderTypes)[number], string> = {
  BEFORE_DUE_DATE: "Before due date",
  ON_DUE_DATE: "On due date",
  OVERDUE: "After due date",
  CUSTOM: "Custom",
};

export const reminderSchema = z.object({
  reminderDate: z.string().refine(validDate, "Enter a valid reminder date."),
  reminderType: z.enum(reminderTypes),
  message: z.string().trim().min(1, "Enter a reminder message.").max(1000),
});

export type ReminderInput = z.infer<typeof reminderSchema>;
