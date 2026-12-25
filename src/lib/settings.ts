import { z } from "zod";
import { currencyPrecision } from "./accounts";

export const dateFormats = {
  DD_MM_YYYY: "DD/MM/YYYY",
  MM_DD_YYYY: "MM/DD/YYYY",
  YYYY_MM_DD: "YYYY-MM-DD",
} as const;
export const dateFormatSchema = z.enum(["DD_MM_YYYY", "MM_DD_YYYY", "YYYY_MM_DD"]);

export const languages = {
  EN: "English",
  MY: "Myanmar (interface remains English)",
} as const;
export const languageSchema = z.enum(["EN", "MY"]);

export const themePreferences = {
  LIGHT: "Light",
  DARK: "Dark",
  SYSTEM: "System default",
} as const;
export const themePreferenceSchema = z.enum(["LIGHT", "DARK", "SYSTEM"]);

export const debtInterestPreferences = {
  NONE: "None",
  FIXED: "Fixed",
  MONTHLY: "Monthly",
  ANNUAL: "Annual",
} as const;
export const debtInterestPreferenceSchema = z.enum(["NONE", "FIXED", "MONTHLY", "ANNUAL"]);

export const interestCalculationMethods = {
  SIMPLE: "Simple",
  COMPOUND: "Compound",
} as const;
export const interestCalculationMethodSchema = z.enum(["SIMPLE", "COMPOUND"]);

export const autoLogoutOptions = [
  { value: 15, label: "15 minutes" },
  { value: 30, label: "30 minutes" },
  { value: 60, label: "1 hour" },
  { value: 240, label: "4 hours" },
] as const;

export const defaultDueDatePresets = [
  { value: "NONE", label: "No default due date" },
  { value: "7", label: "7 days" },
  { value: "15", label: "15 days" },
  { value: "30", label: "30 days" },
  { value: "CUSTOM", label: "Custom" },
] as const;

export const DEFAULT_AUTO_LOGOUT_MINUTES = 240;

const optionalText = (max: number, message?: string) => z.string().trim().max(max, message);

export function validTimeZone(value: string): boolean {
  if (!value || value.length > 100 || value.includes("/../")) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

export function validCurrency(value: string): boolean {
  return /^[A-Z]{3}$/.test(value) && currencyPrecision(value) !== undefined;
}

const dataUrlImagePattern = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const maxProfileImageBytes = 512 * 1024;

export function validProfileImage(value: string): boolean {
  if (/^https:\/\/[^\s]+$/.test(value)) return value.length <= 500;
  if (!dataUrlImagePattern.test(value)) return false;
  const base64 = value.slice(value.indexOf(",") + 1);
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  const bytes = Math.floor((base64.length * 3) / 4) - padding;
  return bytes > 0 && bytes <= maxProfileImageBytes;
}

export const profileSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(100, "Name must be at most 100 characters."),
  phoneNumber: optionalText(50, "Phone number must be at most 50 characters.").refine(
    (value) => !value || /^[0-9+()\-.\s]+$/.test(value),
    "Enter a valid phone number using digits, spaces, and + ( ) - . only.",
  ),
  image: z.string().trim().max(900_000, "Profile photo is too large.").refine(
    (value) => !value || validProfileImage(value),
    "Upload a PNG, JPEG, or WebP image no larger than 512 KB.",
  ),
});
export type ProfileInput = z.infer<typeof profileSchema>;

export const generalSchema = z.object({
  defaultCurrency: z.string().trim().toUpperCase().refine(validCurrency, "Enter a supported ISO currency code."),
  timezone: z.string().trim().refine(validTimeZone, "Select a valid IANA timezone."),
  dateFormat: dateFormatSchema,
  language: languageSchema,
  theme: themePreferenceSchema,
});
export type GeneralInput = z.infer<typeof generalSchema>;

const booleanInput = z.preprocess(
  (value) => value === true || value === "true" || value === "on" || value === "1",
  z.boolean(),
);

const daysInput = z.preprocess(
  (value) => {
    if (value === null || value === undefined) return null;
    if (typeof value === "string") {
      const trimmed = value.trim();
      return trimmed === "" ? null : Number(trimmed);
    }
    return value;
  },
  z.number().int("Enter a whole number of days.").min(1, "Default due date must be between 1 and 3650 days.").max(3650, "Default due date must be between 1 and 3650 days.").nullable(),
);

export const debtPreferencesSchema = z.object({
  defaultDebtType: z.enum(["RECEIVABLE", "PAYABLE"]),
  defaultInterestType: debtInterestPreferenceSchema,
  defaultInterestRate: optionalText(32, "Interest rate must be at most 32 characters."),
  interestCalculationMethod: interestCalculationMethodSchema,
  allowOverpayment: booleanInput,
  defaultDueDateDays: daysInput,
}).superRefine((value, context) => {
  if (value.allowOverpayment) {
    context.addIssue({
      code: "custom",
      path: ["allowOverpayment"],
      message: "Overpayment is not supported by the current payment engine.",
    });
  }
  const rate = value.defaultInterestRate;
  if (value.defaultInterestType === "NONE") {
    if (rate) context.addIssue({ code: "custom", path: ["defaultInterestRate"], message: "Interest rate must be blank when interest type is None." });
    return;
  }
  if (!rate) {
    context.addIssue({ code: "custom", path: ["defaultInterestRate"], message: "Enter an interest rate for the selected interest type." });
    return;
  }
  if (!/^(?:100(?:\.0{1,6})?|\d{1,2}(?:\.\d{1,6})?)$/.test(rate)) {
    context.addIssue({ code: "custom", path: ["defaultInterestRate"], message: "Interest rate must be between 0 and 100 with at most 6 decimal places." });
  }
});
export type DebtPreferencesInput = z.infer<typeof debtPreferencesSchema>;

export const notificationPreferencesSchema = z.object({
  enableDueDateReminders: booleanInput,
  reminderDaysBefore: z.preprocess(
    (value) => typeof value === "string" ? Number(value.trim()) : value,
    z.number().int("Enter a whole number of days.").min(1, "Reminder schedule must be between 1 and 365 days before.").max(365, "Reminder schedule must be between 1 and 365 days before."),
  ),
  enableDueTodayNotification: booleanInput,
  enableOverdueNotification: booleanInput,
});
export type NotificationPreferencesInput = z.infer<typeof notificationPreferencesSchema>;

export const emailPreferencesSchema = z.object({
  enablePaymentEmails: booleanInput,
  enableReceivableEmails: booleanInput,
  enablePayableEmails: booleanInput,
  defaultSendPaymentReceipt: booleanInput,
  emailSenderDisplayName: optionalText(100, "Sender name must be at most 100 characters.").refine(
    (value) => !/[\r\n<>]/.test(value), "Sender name contains invalid characters.",
  ),
  emailReplyTo: optionalText(254).refine(
    (value) => !value || z.email().safeParse(value).success, "Enter a valid reply-to email address.",
  ),
});
export type EmailPreferencesInput = z.infer<typeof emailPreferencesSchema>;

export const paymentReceiptPreferencesSchema = z.object({
  defaultPaymentMethod: z.enum(["CASH", "BANK_TRANSFER", "MOBILE_WALLET", "OTHER"]),
  receiptPrefix: z.string().trim().toUpperCase()
    .min(1, "Enter a receipt prefix.")
    .max(12, "Receipt prefix must be at most 12 characters.")
    .regex(/^[A-Z0-9-]+$/, "Use uppercase letters, digits, and hyphens only."),
  autoGenerateReceiptNumber: booleanInput,
  receiptDisplayName: optionalText(120, "Display name must be at most 120 characters."),
  receiptContactInformation: optionalText(500, "Contact information must be at most 500 characters."),
  receiptFooterMessage: optionalText(300, "Footer message must be at most 300 characters."),
});
export type PaymentReceiptPreferencesInput = z.infer<typeof paymentReceiptPreferencesSchema>;

export const securityPreferencesSchema = z.object({
  autoLogoutMinutes: z.preprocess(
    (value) => typeof value === "string" ? Number(value.trim()) : value,
    z.union([z.literal(15), z.literal(30), z.literal(60), z.literal(240)]),
  ),
});
export type SecurityPreferencesInput = z.infer<typeof securityPreferencesSchema>;

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(128, "Password must be at most 128 characters."),
  newPassword: z.string().min(15, "New password must be between 15 and 128 characters.").max(128, "New password must be between 15 and 128 characters."),
  confirmPassword: z.string().min(1, "Confirm your new password.").max(128),
}).superRefine((value, context) => {
  if (value.newPassword !== value.confirmPassword) {
    context.addIssue({ code: "custom", path: ["confirmPassword"], message: "New passwords do not match." });
  }
  if (value.newPassword === value.currentPassword) {
    context.addIssue({ code: "custom", path: ["newPassword"], message: "New password must be different from the current password." });
  }
});
export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;

export function formatDateValue(value: string | Date, format: keyof typeof dateFormats = "DD_MM_YYYY", timeZone = "Asia/Yangon"): string {
  let year: string, month: string, day: string;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    [year, month, day] = value.split("-");
  } else {
    const date = typeof value === "string" ? new Date(value) : value;
    if (Number.isNaN(date.getTime())) return "—";
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
    const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
    year = get("year"); month = get("month"); day = get("day");
  }
  if (format === "MM_DD_YYYY") return `${month}/${day}/${year}`;
  if (format === "YYYY_MM_DD") return `${year}-${month}-${day}`;
  return `${day}/${month}/${year}`;
}

export function formatDateTimeValue(value: Date | string, format: keyof typeof dateFormats = "DD_MM_YYYY", timeZone = "Asia/Yangon"): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${formatDateValue(date, format, timeZone)} ${get("hour")}:${get("minute")}`;
}

export function addDaysToDate(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function receiptPeriod(date = new Date(), timeZone = "Asia/Yangon"): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}${get("month")}${get("day")}`;
}

export function formatReceiptNumber(prefix: string, period: string, sequence: number): string {
  return `${prefix}-${period}-${String(sequence).padStart(4, "0")}`;
}

export function idleExpired(lastActiveAt: Date, autoLogoutMinutes: number, now = new Date()): boolean {
  return now.getTime() - lastActiveAt.getTime() > autoLogoutMinutes * 60_000;
}
