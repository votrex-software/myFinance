import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { testDatabaseUrl } from "./support/test-database";

test("confirms deletion and archives records with financial references", async ({ page, context }) => {
  const ownerId = process.env.E2E_OWNER_ID;
  const cookie = process.env.E2E_SESSION_COOKIE;
  if (!ownerId || !cookie) throw new Error("Missing isolated test owner or session.");
  await context.addCookies([{ name: "better-auth.session_token", value: cookie, url: "http://127.0.0.1:33181" }]);
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  const emptyAccount = randomUUID(), usedAccount = randomUUID();
  const emptyCategory = randomUUID(), usedCategory = randomUUID();
  const contact = randomUUID(), emptyDebt = randomUUID(), usedDebt = randomUUID();
  try {
    await pool.query(`INSERT INTO "Account" ("id", "userId", "name", "updatedAt") VALUES ($1, $3, 'Delete unused account', now()), ($2, $3, 'Delete used account', now())`, [emptyAccount, usedAccount, ownerId]);
    await pool.query(`INSERT INTO "Transaction" ("id", "userId", "accountId", "type", "amount", "occurredAt", "updatedAt") VALUES ($1, $2, $3, 'INCOME', 10, now(), now())`, [randomUUID(), ownerId, usedAccount]);
    await pool.query(`INSERT INTO "Category" ("id", "userId", "name", "type", "updatedAt") VALUES ($1, $3, 'Delete unused category', 'EXPENSE', now()), ($2, $3, 'Delete budget category', 'EXPENSE', now())`, [emptyCategory, usedCategory, ownerId]);
    await pool.query(`INSERT INTO "Budget" ("id", "userId", "categoryId", "amount", "startDate", "endDate", "updatedAt") VALUES ($1, $2, $3, 500, '2026-01-01', '2026-12-31', now())`, [randomUUID(), ownerId, usedCategory]);
    await pool.query(`INSERT INTO "Contact" ("id", "userId", "name", "contactType", "updatedAt") VALUES ($1, $2, 'Delete test contact', 'PERSONAL', now())`, [contact, ownerId]);
    await pool.query(`INSERT INTO "Debt" ("id", "userId", "contactId", "debtType", "title", "principalAmount", "startDate", "updatedAt") VALUES ($1, $3, $4, 'RECEIVABLE', 'Delete unused debt', 100, '2026-01-01', now()), ($2, $3, $4, 'RECEIVABLE', 'Delete paid debt', 100, '2026-01-01', now())`, [emptyDebt, usedDebt, ownerId, contact]);
    await pool.query(`INSERT INTO "DebtPayment" ("id", "userId", "debtId", "currency", "amount", "paymentDate", "paymentMethod", "updatedAt") VALUES ($1, $2, $3, 'MMK', 10, '2026-01-01', 'CASH', now())`, [randomUUID(), ownerId, usedDebt]);

    await page.goto(`/accounts/${emptyAccount}`);
    page.once("dialog", (dialog) => dialog.dismiss());
    await page.getByRole("button", { name: "Delete account" }).click();
    await expect(page.getByRole("heading", { name: "Delete unused account" })).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Delete account" }).click();
    await expect(page).toHaveURL(/\/accounts$/);
    await page.goto(`/accounts/${usedAccount}`);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Delete account" }).click();
    await expect(page.getByText("Other · MMK · Archived")).toBeVisible();

    await page.goto(`/categories/${emptyCategory}`);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Delete category" }).click();
    await expect(page).toHaveURL(/\/categories$/);
    await page.goto(`/categories/${usedCategory}`);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Delete category" }).click();
    await expect(page.getByText("Expense · Archived")).toBeVisible();
    await page.goto("/budgets");
    const budget = page.getByRole("listitem").filter({ hasText: "Delete budget category" });
    await expect(budget).toContainText("500 MMK");
    page.once("dialog", (dialog) => dialog.accept());
    await budget.getByRole("button", { name: "Delete budget" }).click();
    await expect(page.getByText("No budgets found.")).toBeVisible();

    await page.goto(`/debts/${emptyDebt}`);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Delete debt" }).click();
    await expect(page).toHaveURL(/\/debts$/);
    await page.goto(`/debts/${usedDebt}`);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Delete debt" }).click();
    await expect(page.getByText(/Receivable · PARTIALLY PAID · Archived/)).toBeVisible();
    await expect(page.getByText("10 MMK", { exact: true }).first()).toBeVisible();
  } finally {
    await pool.end();
  }
});
