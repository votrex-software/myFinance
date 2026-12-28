import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { testDatabaseUrl } from "./support/test-database";

test.beforeEach(async ({ context }) => {
  const value = process.env.E2E_SESSION_COOKIE;
  if (!value) throw new Error("Missing isolated test session.");
  await context.addCookies([{ name: "better-auth.session_token", value, url: "http://127.0.0.1:33181" }]);
});

test("manages settings, receipts, security, backup, and about safely", async ({ page }) => {
  const userId = process.env.E2E_OWNER_ID;
  if (!userId) throw new Error("Missing isolated test owner.");
  const app = page.locator("main#main-content:visible");

  await page.goto("/settings");
  await expect(page).toHaveURL(/\/settings\/profile$/);
  await expect(app.getByRole("heading", { name: "Profile", exact: true })).toBeVisible();
  await expect(app.getByLabel("Email address")).toHaveAttribute("readonly", "");
  await app.getByLabel("Full name").fill("E2E Owner");
  await app.getByLabel("Phone number (optional)").fill("+95 9 123 456");
  await expect(app.getByText("You have unsaved changes.")).toBeVisible();
  await app.getByRole("button", { name: "Save profile" }).click();
  await expect(app.getByText("Profile updated.")).toBeVisible();
  await page.reload();
  await expect(app.getByLabel("Full name")).toHaveValue("E2E Owner");
  await expect(app.getByLabel("Phone number (optional)")).toHaveValue("+95 9 123 456");

  await page.goto("/settings/general");
  await app.getByLabel("Default currency").fill("ZZZ");
  await expect(app.getByRole("alert").filter({ hasText: "supported ISO currency" })).toBeVisible();
  await expect(app.getByRole("button", { name: "Save general settings" })).toBeDisabled();
  await app.getByLabel("Default currency").fill("MMK");
  await expect(app.getByRole("alert").filter({ hasText: "supported ISO currency" })).toHaveCount(0);
  await app.getByLabel("Date format").selectOption("MM_DD_YYYY");
  await app.getByLabel("Language").selectOption("MY");
  await app.getByLabel("Theme").selectOption("DARK");
  await expect(page.locator("html")).toHaveAttribute("class", /dark/);
  await app.getByRole("button", { name: "Save general settings" }).click();
  await expect(app.getByText("General settings saved.")).toBeVisible();
  await page.reload();
  await expect(app.locator('select[name="dateFormat"]')).toHaveValue("MM_DD_YYYY");
  await expect(app.locator('select[name="language"]')).toHaveValue("MY");
  await app.locator('select[name="dateFormat"]').selectOption("DD_MM_YYYY");
  await app.locator('select[name="language"]').selectOption("EN");
  await app.locator('select[name="theme"]').selectOption("SYSTEM");
  await app.getByRole("button", { name: "Save general settings" }).click();
  await expect(app.getByText("General settings saved.")).toBeVisible();

  await page.goto("/settings/debt-preferences");
  await app.getByLabel("Default debt type").selectOption("PAYABLE");
  await app.getByLabel("Default interest type").selectOption("FIXED");
  await app.getByLabel("Default interest rate (%)").fill("5.5");
  await app.getByLabel("Default due date for new debts").selectOption("15");
  await app.getByRole("button", { name: "Save debt preferences" }).click();
  await expect(app.getByText(/Debt preferences saved\./)).toBeVisible();
  await page.reload();
  await expect(app.locator('select[name="defaultDebtType"]')).toHaveValue("PAYABLE");
  await expect(app.locator('input[name="defaultInterestRate"]')).toHaveValue("5.5");
  await expect(app.locator('select[name="defaultDueDateMode"]')).toHaveValue("15");

  await page.goto("/settings/notifications");
  await app.getByLabel("Due date reminders").uncheck();
  await app.getByLabel("Reminder schedule", { exact: true }).selectOption("7");
  await app.getByRole("button", { name: "Save notification settings" }).click();
  await expect(app.getByText("Notification preferences saved.")).toBeVisible();
  await page.goto("/notifications");
  await expect(app.getByText("Some sections are hidden by your notification preferences.")).toBeVisible();
  await expect(app.getByRole("heading", { name: "Upcoming debt due dates" })).toHaveCount(0);
  await expect(app.getByRole("heading", { name: "Overdue debts" })).toBeVisible();
  await page.goto("/settings/notifications");
  await app.getByLabel("Due date reminders").check();
  await app.getByLabel("Reminder schedule", { exact: true }).selectOption("1");
  await app.getByRole("button", { name: "Save notification settings" }).click();
  await expect(app.getByText("Notification preferences saved.")).toBeVisible();

  await page.goto("/settings/payment-receipt");
  await app.getByLabel("Receipt prefix").fill("RCPT");
  await app.getByLabel("Business or personal display name").fill("E2E Finance");
  await app.getByLabel("Contact information").fill("Yangon, Myanmar");
  await app.getByLabel("Receipt footer message").fill("Thank you for your payment");
  await app.getByLabel("Default payment method").selectOption("BANK_TRANSFER");
  await expect(app.getByRole("region", { name: "Receipt preview" })).toContainText("E2E Finance");
  await app.getByRole("button", { name: "Save payment settings" }).click();
  await expect(app.getByText(/Payment and receipt settings saved\./)).toBeVisible();

  const pool = new Pool({ connectionString: testDatabaseUrl() });
  const contactId = randomUUID();
  const debtId = randomUUID();
  try {
    await pool.query(`INSERT INTO "Contact" ("id", "userId", "name", "contactType", "updatedAt") VALUES ($1, $2, 'Receipt contact', 'PERSONAL', now())`, [contactId, userId]);
    await pool.query(`INSERT INTO "Debt" ("id", "userId", "contactId", "debtType", "title", "principalAmount", "currency", "startDate", "dueDate", "updatedAt") VALUES ($1, $2, $3, 'PAYABLE', 'Receipt debt', 1000, 'MMK', '2000-01-01', '2099-01-01', now())`, [debtId, userId, contactId]);
    await page.goto(`/debts/${debtId}/payments/new`);
    await expect(app.getByLabel("Payment method")).toHaveValue("BANK_TRANSFER");
    await app.getByRole("textbox", { name: "Amount (MMK)" }).fill("100");
    await app.getByLabel("Payment date").fill("2026-12-25");
    await app.getByRole("textbox", { name: "Transaction ID (required)" }).fill("TXN-RECEIPT-1");
    await app.getByRole("textbox", { name: "Reference number (optional)" }).fill("receipt-ref");
    await app.getByRole("button", { name: "Save payment" }).click();
    await expect(app.getByRole("heading", { name: "Payment details" })).toBeVisible();
    const receiptLink = app.getByRole("link", { name: /^RCPT-\d{8}-\d{4}$/ });
    await expect(receiptLink).toBeVisible();
    await receiptLink.click();
    await expect(app.getByRole("heading", { name: "E2E Finance" })).toBeVisible();
    await expect(app.getByRole("article")).toContainText("Receipt debt");
    await expect(app.getByRole("article")).toContainText("Yangon, Myanmar");
    await expect(app.getByRole("article")).toContainText("Thank you for your payment");
    await expect(app.getByRole("article")).toContainText("TXN-RECEIPT-1");
    await expect(app.getByRole("button", { name: "Print receipt" })).toBeVisible();

    await page.goto("/settings/payment-receipt");
    await app.getByLabel("Receipt prefix").fill("PAY");
    await app.getByLabel("Business or personal display name").fill("");
    await app.getByLabel("Contact information").fill("");
    await app.getByLabel("Receipt footer message").fill("");
    await app.getByLabel("Default payment method").selectOption("CASH");
    await app.getByRole("button", { name: "Save payment settings" }).click();
    await expect(app.getByText(/Payment and receipt settings saved\./)).toBeVisible();
  } finally {
    await pool.end();
  }

  await page.goto("/settings/security");
  await expect(app.getByText("Session tokens and secrets are never displayed.")).toBeVisible();
  await app.getByLabel("Auto logout duration").selectOption("60");
  await app.getByRole("button", { name: "Save auto logout" }).click();
  await expect(app.getByText("Auto logout duration saved.")).toBeVisible();
  await app.getByLabel("Current password").fill("definitely-wrong-password");
  await app.getByLabel("New password", { exact: true }).fill("a-new-test-password-123");
  await app.getByLabel("Confirm new password").fill("a-new-test-password-123");
  await app.getByRole("button", { name: "Change password" }).click();
  await expect(app.getByRole("alert").filter({ hasText: "Current password is incorrect" })).toBeVisible();
  await app.getByLabel("Auto logout duration").selectOption("240");
  await app.getByRole("button", { name: "Save auto logout" }).click();
  await expect(app.getByText("Auto logout duration saved.")).toBeVisible();

  await page.goto("/settings/backup-data");
  await expect(app.getByText(/In-app restore is not available/)).toBeVisible();
  const exportResponse = await page.request.get("/api/settings/export");
  expect(exportResponse.status()).toBe(200);
  expect(exportResponse.headers()["cache-control"]).toContain("private");
  expect(exportResponse.headers()["cache-control"]).toContain("no-store");
  const backup = await exportResponse.json();
  expect(backup.format).toBe("myfinance-data-export");
  expect(backup.integrity.algorithm).toBe("sha256");
  expect(backup.data.user.id).toBe(userId);
  expect(JSON.stringify(backup)).not.toContain("passwordHash");
  await expect(app.getByRole("link", { name: "Download data backup" })).toBeVisible();
  await page.reload();
  await expect(app.getByText(/Last data export/).locator("..")).not.toContainText("No export recorded yet");

  await page.goto("/settings/about");
  await expect(app.locator("dl").getByText("MyFinance", { exact: true })).toBeVisible();
  await expect(app.getByText("Next.js 16, React 19, TypeScript, PostgreSQL 17, Prisma 7")).toBeVisible();
  await expect(app.getByText(/applied/)).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings/profile");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("settings and data export require authentication and reject unauthenticated APIs", async ({ browser, request }) => {
  const response = await request.get("http://127.0.0.1:33181/api/settings/export", { maxRedirects: 0 });
  expect([401, 307, 308]).toContain(response.status());
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    for (const route of ["/settings", "/settings/profile", "/settings/general", "/settings/security", "/settings/backup-data", "/settings/about"]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login/);
    }
  } finally {
    await context.close();
  }
});
