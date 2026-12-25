import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { testDatabaseUrl } from "./support/test-database";

test.beforeEach(async ({ context }) => {
  const value = process.env.E2E_SESSION_COOKIE;
  if (!value) throw new Error("Missing isolated test session.");
  await context.addCookies([{ name: "better-auth.session_token", value, url: "http://127.0.0.1:33181" }]);
});

test("creates, edits, and archives an account without removing its balance", async ({ page }) => {
  await page.goto("/accounts");
  await page.getByRole("link", { name: "Add account" }).click();
  await page.getByRole("textbox", { name: "Account name" }).fill("Test credit card");
  await page.getByRole("combobox", { name: "Account type" }).selectOption("CREDIT_CARD");
  await page.getByRole("textbox", { name: "Opening balance" }).fill("-1500000");
  await page.getByRole("button", { name: "Save account" }).click();
  await expect(page.getByRole("heading", { name: "Test credit card" })).toBeVisible();
  await expect(page.getByText("-1,500,000 MMK")).toHaveCount(2);
  await expect(page.getByText("No transactions for this account yet.")).toBeVisible();

  await page.getByRole("link", { name: "Edit account" }).click();
  await page.getByRole("textbox", { name: "Account name" }).fill("Renamed card");
  await page.getByRole("button", { name: "Save account" }).click();
  await expect(page.getByRole("heading", { name: "Renamed card" })).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Archive account" }).click();
  await expect(page.getByText("Credit Card · MMK · Archived")).toBeVisible();
  await expect(page.getByText("-1,500,000 MMK")).toHaveCount(2);
  await page.getByRole("link", { name: "All accounts" }).click();
  await expect(page.getByRole("link", { name: /Renamed card/ })).toContainText("Archived");
});

test("validates currency precision and prevents anonymous account access", async ({ page, browser }) => {
  await page.goto("/accounts/new");
  await page.getByRole("textbox", { name: "Account name" }).fill("Invalid amount");
  await page.getByRole("textbox", { name: "Opening balance" }).fill("1.5");
  await page.getByRole("button", { name: "Save account" }).click();
  await expect(page.getByText("MMK requires whole units.")).toBeVisible();
  const anonymous = await browser.newContext();
  try {
    const anonymousPage = await anonymous.newPage();
    await anonymousPage.goto("/accounts");
    await expect(anonymousPage).toHaveURL(/\/login/);
  } finally {
    await anonymous.close();
  }
});

test("shows transfer history and balances on both accounts after archiving", async ({ page }) => {
  const userId = process.env.E2E_OWNER_ID;
  if (!userId) throw new Error("Missing isolated test owner.");
  const source = randomUUID();
  const destination = randomUUID();
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    await pool.query(
      `INSERT INTO "Account" ("id", "userId", "name", "type", "openingBalance", "updatedAt")
       VALUES ($1, $3, 'History source', 'CASH', 1000, now()),
              ($2, $3, 'History destination', 'BANK', 100, now())`,
      [source, destination, userId],
    );
    await pool.query(
      `INSERT INTO "Transaction" ("id", "userId", "accountId", "destinationAccountId", "destinationCurrency", "destinationAmount", "exchangeRate", "type", "amount", "occurredAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'MMK', 250, 1, 'TRANSFER', 250, '2026-01-01T00:00:00Z', now())`,
      [randomUUID(), userId, source, destination],
    );
    await page.goto(`/accounts/${source}`);
    await expect(page.getByText("750 MMK", { exact: true })).toBeVisible();
    await expect(page.getByText("Transfer to History destination").first()).toBeVisible();
    await page.getByRole("link", { name: "Edit account" }).click();
    await expect(page.getByRole("textbox", { name: "Opening balance" })).toHaveAttribute("readonly");
    await expect(page.getByRole("textbox", { name: "Currency code" })).toHaveAttribute("readonly");
    await page.getByRole("link", { name: "Cancel" }).click();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Archive account" }).click();
    await expect(page.getByText("Cash · MMK · Archived")).toBeVisible();
    await expect(page.getByText("Transfer to History destination").first()).toBeVisible();
    await page.goto(`/accounts/${destination}`);
    await expect(page.getByText("350 MMK", { exact: true })).toBeVisible();
    await expect(page.getByText("Transfer from History source").first()).toBeVisible();
  } finally {
    await pool.end();
  }
});
