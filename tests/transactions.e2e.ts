import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { testDatabaseUrl } from "./support/test-database";

test.beforeEach(async ({ context }) => {
  const value = process.env.E2E_SESSION_COOKIE;
  if (!value) throw new Error("Missing isolated test session.");
  await context.addCookies([{ name: "better-auth.session_token", value, url: "http://127.0.0.1:33181" }]);
});

test("creates, revises, and voids a cross-currency transfer", async ({ page }) => {
  const userId = process.env.E2E_OWNER_ID;
  if (!userId) throw new Error("Missing isolated test owner.");
  const source = randomUUID();
  const destination = randomUUID();
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    await pool.query(
      `INSERT INTO "Account" ("id", "userId", "name", "currency", "openingBalance", "updatedAt")
       VALUES ($1, $3, 'FX source', 'USD', 100, now()), ($2, $3, 'FX destination', 'MMK', 0, now())`,
      [source, destination, userId],
    );
    await page.goto("/transactions/new");
    await page.getByRole("combobox", { name: "Type" }).selectOption("TRANSFER");
    await page.getByRole("combobox", { name: "Source account" }).selectOption(source);
    await page.getByRole("combobox", { name: "Destination account" }).selectOption(destination);
    await page.getByRole("textbox", { name: "Amount (USD)" }).fill("10.00");
    await page.getByRole("textbox", { name: "Exchange rate" }).fill("2100.5");
    await page.getByLabel("Transaction date").fill("2026-01-01");
    await page.getByRole("textbox", { name: "Description" }).fill("FX transfer example");
    await page.getByRole("button", { name: "Save transaction" }).click();
    await expect(page.getByRole("heading", { name: "FX transfer example" })).toBeVisible();
    await expect(page.getByText("21,005 MMK", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Edit transaction" }).click();
    await page.getByRole("textbox", { name: "Amount (USD)" }).fill("2");
    await page.getByRole("textbox", { name: "Exchange rate" }).fill("2000");
    await page.getByRole("button", { name: "Save transaction" }).click();
    await expect(page.getByText("4,000 MMK", { exact: true })).toBeVisible();
    await page.getByText(/^Edited ·/).click();
    await expect(page.getByText(/"destinationAmount": "21005"/)).toBeVisible();
    await page.getByText("Delete transaction", { exact: true }).click();
    await page.getByRole("textbox", { name: "Reason (optional)" }).fill("Duplicate");
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Confirm void" }).click();
    await expect(page.getByText("Transfer · Voided")).toBeVisible();
    await expect(page.getByText(/^Voided ·/)).toBeVisible();
    await page.goto(`/accounts/${source}`);
    await expect(page.getByText("100.00 USD", { exact: true })).toHaveCount(2);
    await expect(page.getByText(/Voided/)).toBeVisible();
    await page.goto(`/accounts/${destination}`);
    await expect(page.getByText("0 MMK", { exact: true })).toHaveCount(2);
  } finally {
    await pool.end();
  }
});

test("records income and expenses with matching optional categories", async ({ page }) => {
  const userId = process.env.E2E_OWNER_ID;
  if (!userId) throw new Error("Missing isolated test owner.");
  const account = randomUUID();
  const incomeCategory = randomUUID();
  const expenseCategory = randomUUID();
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    await pool.query(`INSERT INTO "Account" ("id", "userId", "name", "openingBalance", "updatedAt") VALUES ($1, $2, 'Cash entries', 1000, now())`, [account, userId]);
    await pool.query(
      `INSERT INTO "Category" ("id", "userId", "name", "type", "updatedAt")
       VALUES ($1, $3, 'Salary fixture', 'INCOME', now()), ($2, $3, 'Food fixture', 'EXPENSE', now())`,
      [incomeCategory, expenseCategory, userId],
    );
    await page.goto("/transactions/new");
    await page.getByRole("combobox", { name: "Type" }).selectOption("INCOME");
    await page.getByRole("combobox", { name: "Account", exact: true }).selectOption(account);
    await page.getByRole("combobox", { name: "Category (optional)" }).selectOption(incomeCategory);
    await page.getByRole("textbox", { name: "Amount (MMK)" }).fill("0");
    await page.getByRole("button", { name: "Save transaction" }).click();
    await expect(page.getByText("Enter a positive amount with valid MMK precision.")).toBeVisible();
    await page.getByRole("textbox", { name: "Amount (MMK)" }).fill("500");
    await page.getByRole("textbox", { name: "Description" }).fill("Salary entry");
    await page.getByRole("button", { name: "Save transaction" }).click();
    await expect(page.getByRole("heading", { name: "Salary entry" })).toBeVisible();

    await page.getByRole("link", { name: "All transactions" }).click();
    await page.getByRole("link", { name: "Add transaction" }).click();
    await page.getByRole("combobox", { name: "Account", exact: true }).selectOption(account);
    await page.getByRole("combobox", { name: "Category (optional)" }).selectOption(expenseCategory);
    await page.getByRole("textbox", { name: "Amount (MMK)" }).fill("125");
    await page.getByRole("textbox", { name: "Description" }).fill("Lunch entry");
    await page.getByRole("textbox", { name: "Notes" }).fill("Searchable note fixture");
    await page.getByRole("button", { name: "Save transaction" }).click();
    await expect(page.getByRole("heading", { name: "Lunch entry" })).toBeVisible();
    await page.goto(`/accounts/${account}`);
    await expect(page.getByText("1,375 MMK", { exact: true })).toBeVisible();
    await page.goto("/transactions");
    await page.getByRole("textbox", { name: "Search description or notes" }).fill("Searchable note fixture");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page.getByRole("link", { name: /^Lunch entry / })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Salary entry / })).toHaveCount(0);
  } finally {
    await pool.end();
  }
});

test("searches, filters, sorts, and paginates transaction history", async ({ page }) => {
  const userId = process.env.E2E_OWNER_ID;
  if (!userId) throw new Error("Missing isolated test owner.");
  const account = randomUUID();
  const otherAccount = randomUUID();
  const category = randomUUID();
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    await pool.query(
      `INSERT INTO "Account" ("id", "userId", "name", "updatedAt")
       VALUES ($1, $3, 'Search account', now()), ($2, $3, 'Other search account', now())`,
      [account, otherAccount, userId],
    );
    await pool.query(
      `INSERT INTO "Category" ("id", "userId", "name", "type", "updatedAt") VALUES ($1, $2, 'Search category', 'INCOME', now())`,
      [category, userId],
    );
    await pool.query(
      `INSERT INTO "Transaction" ("id", "userId", "accountId", "categoryId", "type", "amount", "description", "occurredAt", "updatedAt")
       SELECT gen_random_uuid(), $1::uuid, $2::uuid, $3::uuid, 'INCOME', 1, 'Pagination item ' || i,
         TIMESTAMPTZ '2026-01-01 00:00:00+00' + (i - 1) * interval '1 day', now()
       FROM generate_series(1, 21) AS i`,
      [userId, account, category],
    );
    await pool.query(
      `INSERT INTO "Transaction" ("id", "userId", "accountId", "categoryId", "type", "amount", "description", "occurredAt", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $4, 'INCOME', 1, 'Pagination item other account', '2026-01-01', now()),
              (gen_random_uuid(), $1, $3, NULL, 'INCOME', 1, 'Pagination item no category', '2026-01-01', now()),
              (gen_random_uuid(), $1, $3, $4, 'INCOME', 1, 'Pagination item outside dates', '2026-02-01', now())`,
      [userId, otherAccount, account, category],
    );
    await page.goto("/transactions");
    await page.getByRole("textbox", { name: "Search description or notes" }).fill("Pagination item");
    await page.getByRole("combobox", { name: "Account", exact: true }).selectOption(account);
    await page.getByRole("combobox", { name: "Category", exact: true }).selectOption(category);
    await page.getByLabel("From date").fill("2026-01-01");
    await page.getByLabel("To date").fill("2026-01-21");
    await page.getByRole("combobox", { name: "Sort by date" }).selectOption("oldest");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page.getByText("21 transactions · Dates in Asia/Yangon")).toBeVisible();
    await expect(page.getByRole("link", { name: /^Pagination item 1 2026/ })).toBeVisible();
    await expect(page.getByText("Page 1 of 2")).toBeVisible();
    await page.getByRole("link", { name: "Next", exact: true }).click();
    await expect(page.getByText("Page 2 of 2")).toBeVisible();
    await expect(page.getByRole("link", { name: /^Pagination item 21 2026/ })).toBeVisible();
    await page.getByLabel("To date").fill("2026-01-20");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page.getByText("20 transactions · Dates in Asia/Yangon")).toBeVisible();
    await expect(page.getByText("Page 1 of 1")).toBeVisible();
  } finally {
    await pool.end();
  }
});
