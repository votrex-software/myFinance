import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { testDatabaseUrl } from "./support/test-database";

test.beforeEach(async ({ context }) => {
  const value = process.env.E2E_SESSION_COOKIE;
  if (!value) throw new Error("Missing isolated test session.");
  await context.addCookies([{ name: "better-auth.session_token", value, url: "http://127.0.0.1:33181" }]);
});

test("records, filters, edits, and voids debt payments", async ({ page }) => {
  const userId = process.env.E2E_OWNER_ID;
  if (!userId) throw new Error("Missing isolated test owner.");
  const contactId = randomUUID();
  const debtId = randomUUID();
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    await pool.query(`INSERT INTO "Contact" ("id", "userId", "name", "contactType", "updatedAt") VALUES ($1, $2, 'Payment contact', 'PERSONAL', now())`, [contactId, userId]);
    await pool.query(`INSERT INTO "Debt" ("id", "userId", "contactId", "debtType", "title", "principalAmount", "currency", "startDate", "dueDate", "updatedAt") VALUES ($1, $2, $3, 'RECEIVABLE', 'Payment test debt', 1000, 'MMK', '2000-01-01', '2001-01-01', now())`, [debtId, userId, contactId]);
    await page.goto(`/debts/${debtId}`);
    await page.getByRole("link", { name: "Record payment" }).click();
    await page.getByRole("textbox", { name: "Amount (MMK)" }).fill("200");
    await page.getByLabel("Payment date").fill("2099-01-01");
    await page.getByRole("combobox", { name: "Payment method" }).selectOption("MOBILE_WALLET");
    await expect(page.getByRole("textbox", { name: "Transaction ID (required)" })).toBeVisible();
    await page.evaluate(() => document.querySelector('input[name="transactionId"]')?.removeAttribute("required"));
    await page.getByRole("button", { name: "Save payment" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Enter the transaction ID" })).toBeVisible();
    await page.getByRole("textbox", { name: "Transaction ID (required)" }).fill("TXN-MOBILE-1");
    await page.getByRole("textbox", { name: "Reference number (optional)" }).fill("mobile-ref");
    await page.getByRole("textbox", { name: "Notes (optional)" }).fill("First payment");
    await page.getByRole("button", { name: "Save payment" }).click();
    await expect(page.getByRole("heading", { name: "Payment details" })).toBeVisible();
    await expect(page.getByText("Transaction ID", { exact: true }).locator("..").getByText("TXN-MOBILE-1", { exact: true })).toBeVisible();
    const firstUrl = page.url();
    const receiptResponse = await page.request.get(`${firstUrl}/receipt`);
    expect(receiptResponse.status()).toBe(200);
    expect(await receiptResponse.text()).toContain("TXN-MOBILE-1");
    await page.getByRole("link", { name: "Debt and payments" }).click();
    await expect(page.getByText("Receivable · OVERDUE · Partially paid")).toBeVisible();
    await expect(page.getByText("800 MMK", { exact: true })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Payment progress" })).toHaveAttribute("aria-valuenow", "20");
    await page.getByRole("link", { name: "Record payment" }).click();
    await page.getByRole("textbox", { name: "Amount (MMK)" }).fill("800");
    await page.getByLabel("Payment date").fill("2020-01-01");
    await page.getByRole("combobox", { name: "Payment method" }).selectOption("BANK_TRANSFER");
    await page.getByRole("textbox", { name: "Transaction ID (required)" }).fill("TXN-BANK-1");
    await page.getByRole("textbox", { name: "Reference number (optional)" }).fill("bank-ref");
    await page.getByRole("button", { name: "Save payment" }).click();
    await expect(page.getByRole("heading", { name: "Payment details" })).toBeVisible();
    const secondUrl = page.url();
    await page.getByRole("link", { name: "Debt and payments" }).click();
    await expect(page.getByText("Receivable · PAID")).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Payment progress" })).toHaveAttribute("aria-valuenow", "100");
    await expect(page.getByRole("link", { name: "Record payment" })).toHaveCount(0);

    await page.goto(firstUrl);
    await page.getByRole("link", { name: "Edit payment" }).click();
    await page.getByRole("textbox", { name: "Amount (MMK)" }).fill("300");
    await page.getByRole("button", { name: "Save payment" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "exceeds" })).toBeVisible();
    await page.getByRole("textbox", { name: "Amount (MMK)" }).fill("100");
    await page.getByRole("textbox", { name: "Transaction ID (required)" }).fill("TXN-MOBILE-2");
    await page.getByRole("button", { name: "Save payment" }).click();
    await expect(page.getByRole("heading", { name: "Payment details" })).toBeVisible();
    await expect(page.getByText("Transaction ID", { exact: true }).locator("..").getByText("TXN-MOBILE-2", { exact: true })).toBeVisible();
    await page.getByText(/^Edited ·/).click();
    await expect(page.getByText(/"amount": "200"/)).toBeVisible();
    await expect(page.getByText(/"transactionId": "TXN-MOBILE-1"/)).toBeVisible();
    await page.goto(`/debts/${debtId}`);
    await expect(page.getByText("Transaction ID: TXN-MOBILE-2")).toBeVisible();
    await page.getByRole("combobox", { name: "Payment method" }).selectOption("BANK_TRANSFER");
    await page.getByRole("button", { name: "Filter payments" }).click();
    await expect(page.getByRole("link", { name: /bank-ref/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /mobile-ref/ })).toHaveCount(0);
    await page.getByRole("combobox", { name: "Payment method" }).selectOption("");
    await page.getByLabel("From date").fill("2099-01-01");
    await page.getByLabel("To date").fill("2099-01-01");
    await page.getByRole("button", { name: "Filter payments" }).click();
    await expect(page.getByRole("link", { name: /mobile-ref/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /bank-ref/ })).toHaveCount(0);
    await expect(page.getByText("Remaining balance", { exact: true }).locator("..").getByText("100 MMK", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Edit debt" }).click();
    await page.getByRole("link", { name: "Cancel" }).click();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Archive debt" }).click();
    await expect(page.getByText(/OVERDUE · Partially paid · Archived/)).toBeVisible();
    await page.goto(`/debts/${debtId}/payments/new`);
    await expect(page.getByText("New payments cannot be added to an archived debt.")).toBeVisible();
    await page.goto(secondUrl);
    await page.getByText("Delete payment", { exact: true }).click();
    await page.getByRole("textbox", { name: "Reason (optional)" }).fill("Duplicate");
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Confirm delete" }).click();
    await expect(page.getByText("Payment test debt · Voided")).toBeVisible();
    await page.getByText(/^Voided ·/).click();
    await expect(page.getByText(/"voidReason": "Duplicate"/)).toBeVisible();
    await page.getByRole("link", { name: "Debt and payments" }).click();
    await expect(page.getByText("900 MMK", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /bank-ref/ })).toContainText("Voided");
  } finally {
    await pool.end();
  }
});

test("payment pages require authentication", async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(`/debts/${randomUUID()}/payments/new`);
    await expect(page).toHaveURL(/\/login/);
  } finally {
    await context.close();
  }
});
