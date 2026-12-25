"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  debtPreferencesSchema,
  emailPreferencesSchema,
  generalSchema,
  notificationPreferencesSchema,
  paymentReceiptPreferencesSchema,
  securityPreferencesSchema,
} from "@/lib/settings";
import {
  changePassword,
  SettingsError,
  updateDebtPreferences,
  updateEmailPreferences,
  updateGeneralSettings,
  updateNotificationPreferences,
  updatePaymentReceiptPreferences,
  updateProfile,
  updateSecurityPreferences,
  updateTheme,
} from "@/server/settings";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export type SettingsActionState = { error: string; success?: string };

function failure(error: unknown): SettingsActionState {
  if (error instanceof SettingsError) return { error: error.message };
  console.error("Settings operation failed.");
  return { error: "Unable to save settings. Please try again." };
}

function refresh(path: string) {
  revalidatePath("/settings", "layout");
  revalidatePath(path);
}

export async function updateProfileAction(_state: SettingsActionState, formData: FormData): Promise<SettingsActionState> {
  const session = await requireSession();
  try {
    await updateProfile(prisma, session.user.id, {
      name: String(formData.get("name") ?? ""),
      phoneNumber: String(formData.get("phoneNumber") ?? ""),
      image: String(formData.get("image") ?? ""),
    });
  } catch (error) { return failure(error); }
  refresh("/settings/profile");
  return { error: "", success: "Profile updated." };
}

export async function updateGeneralAction(_state: SettingsActionState, formData: FormData): Promise<SettingsActionState> {
  const session = await requireSession();
  const parsed = generalSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid general settings." };
  try {
    await updateGeneralSettings(prisma, session.user.id, parsed.data);
  } catch (error) { return failure(error); }
  refresh("/settings/general");
  return { error: "", success: "General settings saved." };
}

export async function updateDebtPreferencesAction(_state: SettingsActionState, formData: FormData): Promise<SettingsActionState> {
  const session = await requireSession();
  const mode = String(formData.get("defaultDueDateMode") ?? "NONE");
  const dueDateDays = mode === "CUSTOM" ? String(formData.get("defaultDueDateCustomDays") ?? "") : mode === "NONE" ? "" : mode;
  const parsed = debtPreferencesSchema.safeParse({
    defaultDebtType: String(formData.get("defaultDebtType") ?? ""),
    defaultInterestType: String(formData.get("defaultInterestType") ?? ""),
    defaultInterestRate: String(formData.get("defaultInterestRate") ?? ""),
    interestCalculationMethod: String(formData.get("interestCalculationMethod") ?? ""),
    allowOverpayment: String(formData.get("allowOverpayment") ?? "false") === "true",
    defaultDueDateDays: dueDateDays,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid debt preferences." };
  try {
    await updateDebtPreferences(prisma, session.user.id, parsed.data);
  } catch (error) { return failure(error); }
  refresh("/settings/debt-preferences");
  revalidatePath("/debts/new");
  return { error: "", success: "Debt preferences saved. Existing debts are unchanged." };
}

export async function updateNotificationPreferencesAction(_state: SettingsActionState, formData: FormData): Promise<SettingsActionState> {
  const session = await requireSession();
  const schedule = String(formData.get("reminderSchedule") ?? "1");
  const days = schedule === "CUSTOM" ? String(formData.get("reminderDaysCustom") ?? "") : schedule;
  const parsed = notificationPreferencesSchema.safeParse({
    enableDueDateReminders: formData.get("enableDueDateReminders") === "on",
    reminderDaysBefore: days,
    enableDueTodayNotification: formData.get("enableDueTodayNotification") === "on",
    enableOverdueNotification: formData.get("enableOverdueNotification") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid notification settings." };
  try {
    await updateNotificationPreferences(prisma, session.user.id, parsed.data);
  } catch (error) { return failure(error); }
  refresh("/settings/notifications");
  revalidatePath("/notifications");
  return { error: "", success: "Notification preferences saved." };
}

export async function updatePaymentReceiptPreferencesAction(_state: SettingsActionState, formData: FormData): Promise<SettingsActionState> {
  const session = await requireSession();
  const parsed = paymentReceiptPreferencesSchema.safeParse({
    defaultPaymentMethod: String(formData.get("defaultPaymentMethod") ?? ""),
    receiptPrefix: String(formData.get("receiptPrefix") ?? ""),
    autoGenerateReceiptNumber: formData.get("autoGenerateReceiptNumber") === "on",
    receiptDisplayName: String(formData.get("receiptDisplayName") ?? ""),
    receiptContactInformation: String(formData.get("receiptContactInformation") ?? ""),
    receiptFooterMessage: String(formData.get("receiptFooterMessage") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid payment and receipt settings." };
  try {
    await updatePaymentReceiptPreferences(prisma, session.user.id, parsed.data);
  } catch (error) { return failure(error); }
  refresh("/settings/payment-receipt");
  revalidatePath("/debts/[id]", "page");
  revalidatePath("/debts/[id]/payments/new", "page");
  return { error: "", success: "Payment and receipt settings saved. Existing receipts are unchanged." };
}

export async function updateEmailPreferencesAction(_state: SettingsActionState, formData: FormData): Promise<SettingsActionState> {
  const session = await requireSession();
  const parsed = emailPreferencesSchema.safeParse({
    enablePaymentEmails: formData.get("enablePaymentEmails") === "on",
    enableReceivableEmails: formData.get("enableReceivableEmails") === "on",
    enablePayableEmails: formData.get("enablePayableEmails") === "on",
    defaultSendPaymentReceipt: formData.get("defaultSendPaymentReceipt") === "on",
    emailSenderDisplayName: String(formData.get("emailSenderDisplayName") ?? ""),
    emailReplyTo: String(formData.get("emailReplyTo") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid email settings." };
  try { await updateEmailPreferences(prisma, session.user.id, parsed.data); } catch (error) { return failure(error); }
  refresh("/settings/notifications");
  return { error: "", success: "Email preferences saved." };
}

export async function updateSecurityPreferencesAction(_state: SettingsActionState, formData: FormData): Promise<SettingsActionState> {
  const session = await requireSession();
  const parsed = securityPreferencesSchema.safeParse({ autoLogoutMinutes: String(formData.get("autoLogoutMinutes") ?? "") });
  if (!parsed.success) return { error: "Select a valid auto logout duration." };
  try {
    await updateSecurityPreferences(prisma, session.user.id, parsed.data);
  } catch (error) { return failure(error); }
  refresh("/settings/security");
  return { error: "", success: "Auto logout duration saved." };
}

export async function changePasswordAction(_state: SettingsActionState, formData: FormData): Promise<SettingsActionState> {
  const session = await requireSession();
  try {
    await changePassword(prisma, session.user.id, session.session.id, {
      currentPassword: String(formData.get("currentPassword") ?? ""),
      newPassword: String(formData.get("newPassword") ?? ""),
      confirmPassword: String(formData.get("confirmPassword") ?? ""),
    });
  } catch (error) { return failure(error); }
  return { error: "", success: "Password changed. Other sessions were signed out." };
}

export async function updateHeaderThemeAction(theme: string): Promise<void> {
  const session = await requireSession();
  const parsed = z.enum(["LIGHT", "DARK", "SYSTEM"]).safeParse(theme);
  if (!parsed.success) return;
  try {
    await updateTheme(prisma, session.user.id, parsed.data);
  } catch (error) {
    console.error("Theme preference update failed.", error);
  }
}
