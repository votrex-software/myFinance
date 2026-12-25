import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client";
import {
  debtPreferencesSchema,
  emailPreferencesSchema,
  generalSchema,
  notificationPreferencesSchema,
  passwordChangeSchema,
  paymentReceiptPreferencesSchema,
  profileSchema,
  securityPreferencesSchema,
  type DebtPreferencesInput,
  type EmailPreferencesInput,
  type GeneralInput,
  type NotificationPreferencesInput,
  type PasswordChangeInput,
  type PaymentReceiptPreferencesInput,
  type ProfileInput,
  type SecurityPreferencesInput,
} from "../lib/settings";
import { hashPassword, verifyPassword } from "./password";

export class SettingsError extends Error {}

export type SettingsView = {
  id: string;
  userId: string;
  name: string;
  email: string;
  phoneNumber: string | null;
  image: string | null;
  accountCreatedAt: Date;
  defaultCurrency: string;
  timezone: string;
  dateFormat: "DD_MM_YYYY" | "MM_DD_YYYY" | "YYYY_MM_DD";
  language: "EN" | "MY";
  theme: "LIGHT" | "DARK" | "SYSTEM";
  defaultDebtType: "RECEIVABLE" | "PAYABLE";
  defaultInterestType: "NONE" | "FIXED" | "MONTHLY" | "ANNUAL";
  defaultInterestRate: string | null;
  interestCalculationMethod: "SIMPLE" | "COMPOUND";
  allowOverpayment: boolean;
  defaultDueDateDays: number | null;
  enableDueDateReminders: boolean;
  reminderDaysBefore: number;
  enableDueTodayNotification: boolean;
  enableOverdueNotification: boolean;
  enablePaymentEmails: boolean;
  enableReceivableEmails: boolean;
  enablePayableEmails: boolean;
  defaultSendPaymentReceipt: boolean;
  emailSenderDisplayName: string | null;
  emailReplyTo: string | null;
  defaultPaymentMethod: "CASH" | "BANK_TRANSFER" | "MOBILE_WALLET" | "OTHER";
  receiptPrefix: string;
  autoGenerateReceiptNumber: boolean;
  receiptDisplayName: string | null;
  receiptContactInformation: string | null;
  receiptFooterMessage: string | null;
  autoLogoutMinutes: number;
  lastDataExportAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function issue(error: z.ZodError | { issues: { message?: string }[] }): never {
  throw new SettingsError(error.issues[0]?.message ?? "Invalid settings.");
}

function parse<T>(schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: z.ZodError } }, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) issue(result.error);
  return result.data;
}

async function ensureRecord(prisma: PrismaClient, userId: string) {
  return prisma.userSettings.upsert({ where: { userId }, create: { userId }, update: {} });
}

export async function getSettings(prisma: PrismaClient, userId: string): Promise<SettingsView> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, phoneNumber: true, image: true, currency: true, timezone: true, createdAt: true },
  });
  if (!user) throw new SettingsError("Account not found.");
  const settings = await ensureRecord(prisma, userId);
  return {
    id: settings.id,
    userId: settings.userId,
    name: user.name,
    email: user.email,
    phoneNumber: user.phoneNumber,
    image: user.image,
    accountCreatedAt: user.createdAt,
    defaultCurrency: user.currency,
    timezone: user.timezone,
    dateFormat: settings.dateFormat,
    language: settings.language,
    theme: settings.theme,
    defaultDebtType: settings.defaultDebtType,
    defaultInterestType: settings.defaultInterestType,
    defaultInterestRate: settings.defaultInterestRate ? settings.defaultInterestRate.toFixed() : null,
    interestCalculationMethod: settings.interestCalculationMethod,
    allowOverpayment: settings.allowOverpayment,
    defaultDueDateDays: settings.defaultDueDateDays,
    enableDueDateReminders: settings.enableDueDateReminders,
    reminderDaysBefore: settings.reminderDaysBefore,
    enableDueTodayNotification: settings.enableDueTodayNotification,
    enableOverdueNotification: settings.enableOverdueNotification,
    enablePaymentEmails: settings.enablePaymentEmails,
    enableReceivableEmails: settings.enableReceivableEmails,
    enablePayableEmails: settings.enablePayableEmails,
    defaultSendPaymentReceipt: settings.defaultSendPaymentReceipt,
    emailSenderDisplayName: settings.emailSenderDisplayName,
    emailReplyTo: settings.emailReplyTo,
    defaultPaymentMethod: settings.defaultPaymentMethod,
    receiptPrefix: settings.receiptPrefix,
    autoGenerateReceiptNumber: settings.autoGenerateReceiptNumber,
    receiptDisplayName: settings.receiptDisplayName,
    receiptContactInformation: settings.receiptContactInformation,
    receiptFooterMessage: settings.receiptFooterMessage,
    autoLogoutMinutes: settings.autoLogoutMinutes,
    lastDataExportAt: settings.lastDataExportAt,
    createdAt: settings.createdAt,
    updatedAt: settings.updatedAt,
  };
}

export async function updateProfile(prisma: PrismaClient, userId: string, input: ProfileInput) {
  const data = parse(profileSchema, input);
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw new SettingsError("Account not found.");
  await prisma.user.update({ where: { id: userId }, data: {
    name: data.name,
    phoneNumber: data.phoneNumber || null,
    image: data.image || null,
  } });
}

export async function updateGeneralSettings(prisma: PrismaClient, userId: string, input: GeneralInput) {
  const data = parse(generalSchema, input);
  await prisma.$transaction(async (tx) => {
    const result = await tx.user.updateMany({ where: { id: userId }, data: { currency: data.defaultCurrency, timezone: data.timezone } });
    if (!result.count) throw new SettingsError("Account not found.");
    await tx.userSettings.upsert({
      where: { userId },
      create: { userId, dateFormat: data.dateFormat, language: data.language, theme: data.theme },
      update: { dateFormat: data.dateFormat, language: data.language, theme: data.theme },
    });
  });
}

export async function updateTheme(prisma: PrismaClient, userId: string, theme: SettingsView["theme"]) {
  const result = generalSchema.pick({ theme: true }).safeParse({ theme });
  if (!result.success) throw new SettingsError("Invalid theme.");
  await prisma.userSettings.upsert({ where: { userId }, create: { userId, theme: result.data.theme }, update: { theme: result.data.theme } });
}

export async function updateDebtPreferences(prisma: PrismaClient, userId: string, input: DebtPreferencesInput) {
  const data = parse(debtPreferencesSchema, input);
  await prisma.userSettings.upsert({
    where: { userId },
    create: {
      userId,
      defaultDebtType: data.defaultDebtType,
      defaultInterestType: data.defaultInterestType,
      defaultInterestRate: data.defaultInterestType === "NONE" ? null : data.defaultInterestRate,
      interestCalculationMethod: data.interestCalculationMethod,
      allowOverpayment: data.allowOverpayment,
      defaultDueDateDays: data.defaultDueDateDays,
    },
    update: {
      defaultDebtType: data.defaultDebtType,
      defaultInterestType: data.defaultInterestType,
      defaultInterestRate: data.defaultInterestType === "NONE" ? null : data.defaultInterestRate,
      interestCalculationMethod: data.interestCalculationMethod,
      allowOverpayment: data.allowOverpayment,
      defaultDueDateDays: data.defaultDueDateDays,
    },
  });
}

export async function updateNotificationPreferences(prisma: PrismaClient, userId: string, input: NotificationPreferencesInput) {
  const data = parse(notificationPreferencesSchema, input);
  await prisma.userSettings.upsert({
    where: { userId },
    create: {
      userId,
      enableDueDateReminders: data.enableDueDateReminders,
      reminderDaysBefore: data.reminderDaysBefore,
      enableDueTodayNotification: data.enableDueTodayNotification,
      enableOverdueNotification: data.enableOverdueNotification,
    },
    update: {
      enableDueDateReminders: data.enableDueDateReminders,
      reminderDaysBefore: data.reminderDaysBefore,
      enableDueTodayNotification: data.enableDueTodayNotification,
      enableOverdueNotification: data.enableOverdueNotification,
    },
  });
}

export async function updatePaymentReceiptPreferences(prisma: PrismaClient, userId: string, input: PaymentReceiptPreferencesInput) {
  const data = parse(paymentReceiptPreferencesSchema, input);
  const values = {
    defaultPaymentMethod: data.defaultPaymentMethod,
    receiptPrefix: data.receiptPrefix,
    autoGenerateReceiptNumber: data.autoGenerateReceiptNumber,
    receiptDisplayName: data.receiptDisplayName || null,
    receiptContactInformation: data.receiptContactInformation || null,
    receiptFooterMessage: data.receiptFooterMessage || null,
  };
  await prisma.userSettings.upsert({ where: { userId }, create: { userId, ...values }, update: values });
}

export async function updateEmailPreferences(prisma: PrismaClient, userId: string, input: EmailPreferencesInput) {
  const data = parse(emailPreferencesSchema, input);
  const values = {
    ...data,
    emailSenderDisplayName: data.emailSenderDisplayName || null,
    emailReplyTo: data.emailReplyTo || null,
  };
  await prisma.userSettings.upsert({ where: { userId }, create: { userId, ...values }, update: values });
}

export async function updateSecurityPreferences(prisma: PrismaClient, userId: string, input: SecurityPreferencesInput) {
  const data = parse(securityPreferencesSchema, input);
  await prisma.userSettings.upsert({ where: { userId }, create: { userId, autoLogoutMinutes: data.autoLogoutMinutes }, update: { autoLogoutMinutes: data.autoLogoutMinutes } });
}

export async function changePassword(prisma: PrismaClient, userId: string, currentSessionId: string, input: PasswordChangeInput) {
  const data = parse(passwordChangeSchema, input);
  const account = await prisma.authAccount.findFirst({ where: { userId, providerId: "credential" }, select: { id: true, password: true } });
  if (!account?.password) throw new SettingsError("Password sign-in is not configured for this account.");
  if (!(await verifyPassword({ hash: account.password, password: data.currentPassword }))) {
    throw new SettingsError("Current password is incorrect.");
  }
  if (await verifyPassword({ hash: account.password, password: data.newPassword })) {
    throw new SettingsError("New password must be different from the current password.");
  }
  const passwordHash = await hashPassword(data.newPassword);
  await prisma.$transaction(async (tx) => {
    const updated = await tx.authAccount.updateMany({
      where: { id: account.id, userId, providerId: "credential", password: account.password },
      data: { password: passwordHash },
    });
    if (!updated.count) throw new SettingsError("Password changed in another request. Reload and try again.");
    await tx.authSession.deleteMany({ where: { userId, id: { not: currentSessionId } } });
  });
}

export async function getSecurityOverview(prisma: PrismaClient, userId: string, currentSessionId: string) {
  const [user, sessions] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { email: true, createdAt: true } }),
    prisma.authSession.findMany({
      where: { userId },
      select: { id: true, createdAt: true, expiresAt: true, updatedAt: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);
  if (!user) throw new SettingsError("Account not found.");
  const current = sessions.find((session) => session.id === currentSessionId) ?? null;
  const previous = sessions.find((session) => session.id !== currentSessionId) ?? null;
  return {
    email: user.email,
    accountCreatedAt: user.createdAt,
    currentSession: current ? { createdAt: current.createdAt, expiresAt: current.expiresAt, updatedAt: current.updatedAt } : null,
    lastLoginAt: sessions[0]?.createdAt ?? null,
    previousLoginAt: previous?.createdAt ?? null,
    activeSessionCount: sessions.length,
  };
}

function jsonSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function exportUserData(prisma: PrismaClient, userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, phoneNumber: true, image: true, currency: true, timezone: true, createdAt: true, updatedAt: true },
  });
  if (!user) throw new SettingsError("Account not found.");
  const exportedAt = new Date();
  await prisma.userSettings.upsert({ where: { userId }, create: { userId, lastDataExportAt: exportedAt }, update: { lastDataExportAt: exportedAt } });
  const [settings, accounts, categories, transactions, transactionRevisions, budgets, recurringTransactions, contacts, debts, debtPayments, debtPaymentRevisions, reminders, paymentReceipts] = await Promise.all([
    prisma.userSettings.findUnique({ where: { userId } }),
    prisma.account.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.category.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.transaction.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.transactionRevision.findMany({ where: { transaction: { userId } }, orderBy: { createdAt: "asc" } }),
    prisma.budget.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.recurringTransaction.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.contact.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.debt.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.debtPayment.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.debtPaymentRevision.findMany({ where: { payment: { userId } }, orderBy: { createdAt: "asc" } }),
    prisma.reminder.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.paymentReceipt.findMany({ where: { userId }, orderBy: { issuedAt: "asc" } }),
  ]);
  const data = jsonSafe({
    user, settings, accounts, categories, transactions, transactionRevisions, budgets, recurringTransactions,
    contacts, debts, debtPayments, debtPaymentRevisions, reminders, paymentReceipts,
  });
  const digest = createHash("sha256").update(JSON.stringify(data)).digest("hex");
  return {
    format: "myfinance-data-export",
    version: 1,
    exportedAt: exportedAt.toISOString(),
    notes: "Owner data export. It excludes authentication credentials, sessions, and database internals. It is not a full PostgreSQL backup and cannot be restored automatically.",
    integrity: { algorithm: "sha256", digest },
    data,
  };
}

function appVersion(): string {
  try {
    const packageJson = JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as { version?: string };
    return packageJson.version ?? "unknown";
  } catch {
    return "unknown";
  }
}

export async function getAboutInfo(prisma: PrismaClient) {
  let migrations: { applied: number; latestName: string | null; latestAt: Date | null } | null = null;
  try {
    const rows = await prisma.$queryRaw<{ applied: number; latestName: string | null; latestAt: Date | null }[]>`
      SELECT
        (SELECT COUNT(*)::integer FROM "_prisma_migrations" WHERE "finished_at" IS NOT NULL) AS "applied",
        (SELECT "migration_name" FROM "_prisma_migrations" WHERE "finished_at" IS NOT NULL ORDER BY "finished_at" DESC, "migration_name" DESC LIMIT 1) AS "latestName",
        (SELECT "finished_at" FROM "_prisma_migrations" WHERE "finished_at" IS NOT NULL ORDER BY "finished_at" DESC, "migration_name" DESC LIMIT 1) AS "latestAt"
    `;
    migrations = rows[0] ?? null;
  } catch {
    migrations = null;
  }
  const environment = process.env.NODE_ENV === "production" ? "Production" : process.env.NODE_ENV === "test" ? "Test" : "Development";
  return {
    name: "MyFinance",
    version: appVersion(),
    environment,
    migrations,
    stack: "Next.js 16, React 19, TypeScript, PostgreSQL 17, Prisma 7",
  };
}
