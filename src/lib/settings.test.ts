import { describe, expect, it } from "vitest";
import {
  addDaysToDate,
  debtPreferencesSchema,
  formatDateValue,
  formatDateTimeValue,
  formatReceiptNumber,
  generalSchema,
  idleExpired,
  notificationPreferencesSchema,
  passwordChangeSchema,
  paymentReceiptPreferencesSchema,
  profileSchema,
  receiptPeriod,
  securityPreferencesSchema,
  validCurrency,
  validProfileImage,
  validTimeZone,
} from "./settings";

describe("settings validation", () => {
  it("validates currencies, timezones, and profile images", () => {
    expect(validCurrency("MMK")).toBe(true);
    expect(validCurrency("USD")).toBe(true);
    expect(validCurrency("ZZZ")).toBe(false);
    expect(validCurrency("mmk")).toBe(false);
    expect(validTimeZone("Asia/Yangon")).toBe(true);
    expect(validTimeZone("UTC")).toBe(true);
    expect(validTimeZone("Not/AZone")).toBe(false);
    expect(validTimeZone("")).toBe(false);
    const png = "data:image/png;base64,iVBORw0KGgo=";
    expect(validProfileImage(png)).toBe(true);
    expect(validProfileImage("data:image/gif;base64,R0lGODlh")).toBe(false);
    expect(validProfileImage("javascript:alert(1)")).toBe(false);
  });

  it("validates profile, general, and password inputs", () => {
    expect(profileSchema.safeParse({ name: " Owner ", phoneNumber: "+95 9 123", image: "" }).success).toBe(true);
    expect(profileSchema.safeParse({ name: "", phoneNumber: "", image: "" }).success).toBe(false);
    expect(profileSchema.safeParse({ name: "Owner", phoneNumber: "<script>", image: "" }).success).toBe(false);
    expect(generalSchema.safeParse({ defaultCurrency: "mmk", timezone: "Asia/Yangon", dateFormat: "DD_MM_YYYY", language: "EN", theme: "SYSTEM" }).success).toBe(true);
    expect(generalSchema.safeParse({ defaultCurrency: "ZZZ", timezone: "Asia/Yangon", dateFormat: "DD_MM_YYYY", language: "EN", theme: "SYSTEM" }).success).toBe(false);
    expect(generalSchema.safeParse({ defaultCurrency: "MMK", timezone: "Bad/Zone", dateFormat: "DD_MM_YYYY", language: "EN", theme: "SYSTEM" }).success).toBe(false);
    expect(passwordChangeSchema.safeParse({ currentPassword: "old", newPassword: "short", confirmPassword: "short" }).success).toBe(false);
    expect(passwordChangeSchema.safeParse({ currentPassword: "old-password-123", newPassword: "abcdefghijklmnop", confirmPassword: "different-password" }).success).toBe(false);
    expect(passwordChangeSchema.safeParse({ currentPassword: "same-password-123", newPassword: "same-password-123", confirmPassword: "same-password-123" }).success).toBe(false);
    expect(passwordChangeSchema.safeParse({ currentPassword: "old-password-123", newPassword: "abcdefghijklmnop", confirmPassword: "abcdefghijklmnop" }).success).toBe(true);
  });

  it("validates debt, notification, receipt, and security preferences", () => {
    const baseDebt = { defaultDebtType: "RECEIVABLE", defaultInterestType: "NONE", defaultInterestRate: "", interestCalculationMethod: "SIMPLE", allowOverpayment: false, defaultDueDateDays: "" };
    expect(debtPreferencesSchema.safeParse(baseDebt).data?.defaultDueDateDays).toBeNull();
    expect(debtPreferencesSchema.safeParse({ ...baseDebt, defaultDueDateDays: "30" }).data?.defaultDueDateDays).toBe(30);
    expect(debtPreferencesSchema.safeParse({ ...baseDebt, defaultDueDateDays: "0" }).success).toBe(false);
    expect(debtPreferencesSchema.safeParse({ ...baseDebt, defaultInterestType: "FIXED", defaultInterestRate: "5.5" }).success).toBe(true);
    expect(debtPreferencesSchema.safeParse({ ...baseDebt, defaultInterestType: "FIXED", defaultInterestRate: "100.1" }).success).toBe(false);
    expect(debtPreferencesSchema.safeParse({ ...baseDebt, defaultInterestType: "FIXED", defaultInterestRate: "-1" }).success).toBe(false);
    expect(debtPreferencesSchema.safeParse({ ...baseDebt, defaultInterestRate: "5" }).success).toBe(false);
    expect(debtPreferencesSchema.safeParse({ ...baseDebt, allowOverpayment: true }).success).toBe(false);

    const baseNotify = { enableDueDateReminders: true, reminderDaysBefore: "1", enableDueTodayNotification: true, enableOverdueNotification: true };
    expect(notificationPreferencesSchema.safeParse(baseNotify).success).toBe(true);
    expect(notificationPreferencesSchema.safeParse({ ...baseNotify, reminderDaysBefore: "0" }).success).toBe(false);
    expect(notificationPreferencesSchema.safeParse({ ...baseNotify, reminderDaysBefore: "366" }).success).toBe(false);
    expect(notificationPreferencesSchema.safeParse({ ...baseNotify, reminderDaysBefore: "3" }).data?.reminderDaysBefore).toBe(3);

    const baseReceipt = { defaultPaymentMethod: "CASH", receiptPrefix: "pay", autoGenerateReceiptNumber: "true", receiptDisplayName: "", receiptContactInformation: "", receiptFooterMessage: "" };
    expect(paymentReceiptPreferencesSchema.safeParse(baseReceipt).data?.receiptPrefix).toBe("PAY");
    expect(paymentReceiptPreferencesSchema.safeParse({ ...baseReceipt, receiptPrefix: "BAD PREFIX!" }).success).toBe(false);
    expect(paymentReceiptPreferencesSchema.safeParse({ ...baseReceipt, receiptPrefix: "" }).success).toBe(false);
    expect(securityPreferencesSchema.safeParse({ autoLogoutMinutes: "60" }).success).toBe(true);
    expect(securityPreferencesSchema.safeParse({ autoLogoutMinutes: "45" }).success).toBe(false);
  });

  it("formats dates, times, due dates, receipt numbers, and idle expiry", () => {
    expect(formatDateValue("2026-12-25", "DD_MM_YYYY")).toBe("25/12/2026");
    expect(formatDateValue("2026-12-25", "MM_DD_YYYY")).toBe("12/25/2026");
    expect(formatDateValue("2026-12-25", "YYYY_MM_DD")).toBe("25/12/2026".split("/").reverse().join("-"));
    expect(formatDateTimeValue(new Date("2026-12-25T18:30:00Z"), "YYYY_MM_DD", "Asia/Yangon")).toBe("2026-12-26 01:00");
    expect(addDaysToDate("2026-12-25", 7)).toBe("2027-01-01");
    expect(receiptPeriod(new Date("2026-12-25T18:30:00Z"), "Asia/Yangon")).toBe("20261226");
    expect(formatReceiptNumber("PAY", "20261226", 7)).toBe("PAY-20261226-0007");
    const now = new Date("2026-12-25T12:00:00Z");
    expect(idleExpired(new Date(now.getTime() - 14 * 60_000), 15, now)).toBe(false);
    expect(idleExpired(new Date(now.getTime() - 16 * 60_000), 15, now)).toBe(true);
  });
});
