import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { testDatabaseUrl } from "./support/test-database";

test.beforeEach(async ({ context }) => {
  const value = process.env.E2E_SESSION_COOKIE;
  if (!value) throw new Error("Missing isolated test session.");
  await context.addCookies([{ name: "better-auth.session_token", value, url: "http://127.0.0.1:33181" }]);
});

test("creates, edits, tracks spending, and deletes a budget", async ({ page }) => {
  const userId = process.env.E2E_OWNER_ID;
  if (!userId) throw new Error("Missing isolated test owner.");
  const accountId = randomUUID();
  const categoryId = randomUUID();
  const categoryName = `Budget category ${categoryId.slice(0, 8)}`;
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    await pool.query(
      `INSERT INTO "Account" ("id", "userId", "name", "currency", "openingBalance", "updatedAt")
       VALUES ($1, $2, 'Budget cash', 'MMK', 0, now())`,
      [accountId, userId],
    );
    await pool.query(
      `INSERT INTO "Category" ("id", "userId", "name", "type", "color", "icon", "updatedAt")
       VALUES ($1, $2, $3, 'EXPENSE', '#ea580c', 'utensils', now())`,
      [categoryId, userId, categoryName],
    );
    await pool.query(
      `INSERT INTO "Transaction" ("id", "userId", "accountId", "categoryId", "type", "currency", "amount", "description", "occurredAt", "voidedAt", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, 'EXPENSE', 'MMK', 300, 'Budget expense', '2026-01-10T00:00:00Z', NULL, now()),
              (gen_random_uuid(), $1, $2, $3, 'EXPENSE', 'MMK', 500, 'Voided budget expense', '2026-01-11T00:00:00Z', now(), now()),
              (gen_random_uuid(), $1, $2, $3, 'INCOME', 'MMK', 1000, 'Budget income', '2026-01-12T00:00:00Z', NULL, now()),
              (gen_random_uuid(), $1, $2, $3, 'EXPENSE', 'MMK', 200, 'February budget expense', '2026-02-01T00:00:00Z', NULL, now())`,
      [userId, accountId, categoryId],
    );

    await page.goto("/budgets/new");
    const main = page.locator("main#main-content:visible");
    await main.getByRole("combobox", { name: "Expense category" }).selectOption(categoryId);
    await main.getByRole("textbox", { name: "Budget amount (MMK)" }).fill("1000");
    await main.getByLabel("Start date").fill("2026-01-01");
    await main.getByLabel("End date").fill("2025-12-31");
    await main.getByRole("button", { name: "Save budget" }).click();
    await expect(main.getByText("End date cannot be before the start date.")).toBeVisible();
    await main.getByLabel("End date").fill("2026-01-31");
    await main.getByRole("button", { name: "Save budget" }).click();

    await expect(page).toHaveURL(/\/budgets$/);
    await expect(main.getByRole("heading", { name: "Budgets" })).toBeVisible();
    await expect(main.getByRole("heading", { name: categoryName })).toBeVisible();
    await expect(main.getByText("300 MMK", { exact: true })).toBeVisible();
    await expect(main.getByText("Remaining 700 MMK", { exact: true })).toBeVisible();
    await expect(main.getByText("30.00%", { exact: true })).toBeVisible();
    await expect(main.getByRole("progressbar", { name: `${categoryName} budget progress` })).toHaveAttribute("aria-valuenow", "30");

    await main.getByRole("link", { name: "Edit budget" }).click();
    await expect(page.getByRole("textbox", { name: "Budget amount (MMK)" })).toHaveValue("1000");
    await page.getByRole("textbox", { name: "Budget amount (MMK)" }).fill("250");
    await page.getByRole("button", { name: "Save budget" }).click();
    await expect(page).toHaveURL(/\/budgets$/);
    await expect(main.getByText("Over budget by 50 MMK", { exact: true })).toBeVisible();
    await expect(main.getByText("120.00%", { exact: true })).toBeVisible();

    page.once("dialog", (dialog) => dialog.accept());
    await main.getByRole("button", { name: "Delete budget" }).click();
    await expect(main.getByRole("heading", { name: categoryName })).toHaveCount(0);
    await expect(main.getByText("No budgets found.")).toBeVisible();
  } finally {
    await pool.query(`DELETE FROM "Budget" WHERE "userId" = $1`, [userId]);
    await pool.query(`DELETE FROM "Transaction" WHERE "userId" = $1`, [userId]);
    await pool.query(`DELETE FROM "Category" WHERE "userId" = $1 AND "name" = $2`, [userId, categoryName]);
    await pool.query(`DELETE FROM "Account" WHERE "userId" = $1 AND "name" = 'Budget cash'`, [userId]);
    await pool.end();
  }
});

test("protects budget routes for anonymous visitors", async ({ browser }) => {
  const anonymous = await browser.newContext();
  try {
    const page = await anonymous.newPage();
    await page.goto("/budgets");
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/budgets/new");
    await expect(page).toHaveURL(/\/login/);
  } finally {
    await anonymous.close();
  }
});
